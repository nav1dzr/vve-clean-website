-- Bound direct bookings and later snapshots to the original visit. Older
-- rows without a visit fall back to booking creation, never a later deposit.
-- A missing visit and missing creation time cannot prove an eligible age.
create or replace function public.booking_measurement_in_retention(
  o public.booking_measurement_outbox
) returns boolean language sql stable security invoker
set search_path = pg_catalog, pg_temp as $$
  select exists (
    select 1 from public.bookings b
    where b.id = o.booking_id
      and least(b.created_at, b.attribution_first_touch_at) > now() - interval '90 days'
      and least(o.created_at, public.booking_measurement_retention_origin(o.attribution, o.created_at))
        > now() - interval '90 days'
  )
$$;
revoke all on function public.booking_measurement_in_retention(public.booking_measurement_outbox)
  from public, anon, authenticated;

-- Both the combined claim and the final deposit recheck call this guard.
create or replace function public.booking_click_measurement_eligible(
  o public.booking_measurement_outbox
) returns boolean language sql stable security invoker
set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.bookings b
    where b.id = o.booking_id
      and public.booking_measurement_in_retention(o)
      and not o.is_test and not b.measurement_is_test
      and b.measurement_advertising_consent
      and b.measurement_consent_withdrawn_at is null
      and b.measurement_consent_recorded_at <= o.created_at
      and nullif(btrim(b.measurement_consent_version), '') is not null
      and o.consent->'advertising' = 'true'::jsonb
      and o.consent->>'version' = b.measurement_consent_version
      and nullif(o.consent->>'recorded_at','') is not null
      and o.consent->>'withdrawn_at' is null
      and case
        when o.attribution->>'gclid' ~ '^[A-Za-z0-9._~-]{1,200}$'
          then o.attribution->'gclid' = to_jsonb(b.gclid)
        when o.attribution->>'gbraid' ~ '^[A-Za-z0-9._~-]{1,200}$'
          then o.attribution->'gbraid' = to_jsonb(b.gbraid)
        when o.attribution->>'wbraid' ~ '^[A-Za-z0-9._~-]{1,200}$'
          then o.attribution->'wbraid' = to_jsonb(b.wbraid)
        else false end
  )
$$;
revoke all on function public.booking_click_measurement_eligible(public.booking_measurement_outbox)
  from public,anon,authenticated;

-- Cover request-only and legacy rollback modes, including stale leases. A
-- status check for an accepted upload uses only its receipt and stays possible.
create or replace function public.claim_booking_request_measurements(
  p_since timestamptz, p_limit integer default 10
) returns setof public.booking_measurement_outbox
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_since is null or not isfinite(p_since) then
    raise exception 'A finite request activation cutoff is required';
  end if;
  -- Unknown external outcome is held, never reclaimed/resubmitted. This also
  -- covers a crash after provider acceptance but before receipt persistence.
  update public.booking_measurement_outbox set status='suppressed',
    claimed_at=null,next_attempt_at=null,last_error='request_send_outcome_unknown'
    where event_name='booking_request_submitted' and provider='google_data_manager'
      and is_test=false and occurred_at >= p_since and created_at >= p_since
      and status='sending' and claimed_at < now()-interval '10 minutes';
  return query
  with due as (
    select id,status from public.booking_measurement_outbox candidate
    where event_name = 'booking_request_submitted'
      and provider = 'google_data_manager' and is_test = false
      and occurred_at >= p_since and created_at >= p_since
      and (status='submitted' or public.booking_measurement_in_retention(candidate))
      and (
        (status in ('pending','failed') and attempts < 8
          and (next_attempt_at is null or next_attempt_at <= now()))
        or (status = 'submitted' and (next_attempt_at is null or next_attempt_at <= now())
          and (claimed_at is null or claimed_at < now() - interval '10 minutes'))
      )
    order by created_at for update skip locked limit least(greatest(p_limit,1),25)
  )
  update public.booking_measurement_outbox o set
    status=case when due.status='submitted' then 'submitted' else 'sending' end,
    attempts=o.attempts+case when due.status='submitted' then 0 else 1 end,
    status_checks=o.status_checks+case when due.status='submitted' then 1 else 0 end,
    claimed_at=now(),
    last_error=case when due.status='submitted' then o.last_error else null end
  from due where o.id=due.id returning o.*;
end $$;
revoke all on function public.claim_booking_request_measurements(timestamptz,integer) from public,anon,authenticated;
grant execute on function public.claim_booking_request_measurements(timestamptz,integer) to service_role;

create or replace function public.claim_booking_measurements(p_limit integer default 10)
returns setof public.booking_measurement_outbox language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  return query
  with due as (
    select id,status from public.booking_measurement_outbox candidate
    where (status='submitted' or public.booking_measurement_in_retention(candidate))
    and (
      (status in ('pending','failed') and attempts < 8
        and (next_attempt_at is null or next_attempt_at <= now()))
      or (status = 'sending' and attempts < 8
        and claimed_at < now() - interval '10 minutes')
      or (status = 'submitted' and (next_attempt_at is null or next_attempt_at <= now())
        and (claimed_at is null or claimed_at < now() - interval '10 minutes'))
    )
    order by created_at for update skip locked limit least(greatest(p_limit,1),25)
  )
  update public.booking_measurement_outbox o set
    status=case when due.status='submitted' then 'submitted' else 'sending' end,
    attempts=o.attempts+case when due.status='submitted' then 0 else 1 end,
    status_checks=o.status_checks+case when due.status='submitted' then 1 else 0 end,
    claimed_at=now(),
    last_error=case when due.status='submitted' then o.last_error else null end
  from due where o.id=due.id returning o.*;
end $$;
revoke all on function public.claim_booking_measurements(integer) from public, anon, authenticated;
grant execute on function public.claim_booking_measurements(integer) to service_role;

create or replace function public.purge_expired_booking_measurement()
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  -- Check snapshots before erasing the original booking timestamp. Preserve
  -- existing receipts and their outcome, including accepted uploads in review.
  update public.booking_measurement_outbox o set
    match_data='{}'::jsonb, attribution='{}'::jsonb,
    status=case when status in ('pending','failed','sending') then 'suppressed' else status end,
    claimed_at=case when status not in ('pending','failed','sending') then claimed_at end,
    next_attempt_at=case when status not in ('pending','failed','sending') then next_attempt_at end,
    last_error=case when status='sending' then
        case when event_name='deposit_paid' then 'deposit_send_outcome_unknown' else 'request_send_outcome_unknown' end
      when status in ('pending','failed') then 'measurement_expired' else last_error end
    where (match_data <> '{}'::jsonb or attribution <> '{}'::jsonb or status in ('pending','failed','sending'))
      and not public.booking_measurement_in_retention(o);
  update public.bookings set gclid=null,gbraid=null,wbraid=null,
    first_source=case when first_source='admin_manual' then 'admin_manual' end,
    last_source=case when first_source='admin_manual' then 'admin_manual' end,
    utm_source=null,utm_medium=null,utm_campaign=null,
    utm_content=null,utm_term=null,landing_page=null,attribution_first_touch_at=null,
    measurement_email_sha256=null,measurement_phone_sha256=null
    where coalesce(least(created_at,attribution_first_touch_at),'-infinity'::timestamptz)
        <= now() - interval '90 days'
      and (num_nonnulls(attribution_first_touch_at,gclid,gbraid,wbraid,utm_source,utm_medium,
        utm_campaign,utm_content,utm_term,landing_page,measurement_email_sha256,measurement_phone_sha256)>0
        or first_source <> 'admin_manual' or last_source <> 'admin_manual');
  update public.contact_enquiries set attribution='{}'::jsonb
    where attribution <> '{}'::jsonb and (
      attribution->'schema_version' is distinct from '1'::jsonb
      or attribution#>'{measurement_consent,advertising}' is distinct from 'true'::jsonb
      or least(created_at, public.booking_measurement_retention_origin(attribution,created_at))
         <= now() - interval '90 days');
  delete from public.booking_measurement_outbox
    where status in ('validated','delivered','suppressed') and created_at < now() - interval '400 days';
end $$;
revoke all on function public.purge_expired_booking_measurement() from public, anon, authenticated;
grant execute on function public.purge_expired_booking_measurement() to service_role;
