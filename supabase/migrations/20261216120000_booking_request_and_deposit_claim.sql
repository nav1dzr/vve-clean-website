-- Opt-in click-only scope. Preserve the existing request-only and legacy RPCs.
-- Do not enable delivery or backfill rows here. Deploy only after the deferred
-- deposit gates in 20261213120000, and choose a fresh deposit activation time.
-- Roll back by selecting the existing request-only scope first.

-- Match the first valid click ID in the same order as the Data Manager adapter.
-- Neither the outbox's optional hashed identities nor a later consent grant
-- can make a row without its original advertising consent eligible.
create or replace function public.booking_click_measurement_eligible(
  o public.booking_measurement_outbox
) returns boolean language sql stable security invoker
set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.bookings b
    where b.id = o.booking_id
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

-- Recheck just before dispatch. A refund, review, cancellation or consent
-- withdrawal after the initial claim must prevent sending. Independent of
-- outbox status: the caller verifies the send lease separately.
create or replace function public.booking_deposit_measurement_eligible(
  p_outbox_id uuid, p_deposit_since timestamptz
) returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.booking_measurement_outbox o
    join public.booking_journey_payments p on p.booking_id = o.booking_id
      and p.created_at = o.occurred_at and p.amount_pence = o.amount_pence and p.currency = o.currency
    where o.id = p_outbox_id and isfinite(p_deposit_since)
      and o.event_name = 'deposit_paid' and o.provider = 'google_data_manager'
      and o.canonical_event_version = 2
      and o.event_key = 'booking:' || o.booking_id::text || ':deposit_paid'
      and o.occurred_at >= p_deposit_since and o.created_at >= p_deposit_since
      and o.occurred_at <= now() and o.created_at <= now()
      and o.amount_pence = 3000 and o.currency = 'gbp'
      and (
        (o.payment_type = 'stripe_deposit' and p.kind = 'deposit'
          and o.payment_external_id ~ '^cs_live_[A-Za-z0-9_-]{1,191}$'
          and p.external_id = o.payment_external_id)
        or (o.payment_type = 'bank_transfer_deposit' and p.kind = 'manual_deposit'
          and o.payment_external_id is null)
      )
      and public.booking_click_measurement_eligible(o)
      and public.booking_deposit_matches_agreement(p, o.created_at)
  )
$$;
revoke all on function public.booking_deposit_measurement_eligible(uuid,timestamptz)
  from public,anon,authenticated;
grant execute on function public.booking_deposit_measurement_eligible(uuid,timestamptz)
  to service_role;

create or replace function public.claim_booking_request_and_deposit_measurements(
  p_since timestamptz, p_deposit_since timestamptz, p_limit integer default 10
) returns setof public.booking_measurement_outbox
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_since is null or not isfinite(p_since)
    or p_deposit_since is null or not isfinite(p_deposit_since)
    or p_deposit_since < p_since then
    raise exception 'Finite request and deposit activation cutoffs in order are required';
  end if;
  -- A worker may have died after provider acceptance. A stale send has an
  -- unknown outcome and must be reconciled manually, never reclaimed.
  with stale as (
    select id from public.booking_measurement_outbox
    where provider = 'google_data_manager' and is_test = false
      and (
        (event_name = 'booking_request_submitted' and occurred_at >= p_since and created_at >= p_since)
        or (event_name = 'deposit_paid' and occurred_at >= p_deposit_since and created_at >= p_deposit_since)
      )
      and status = 'sending' and (claimed_at is null or claimed_at < now() - interval '10 minutes')
    for update skip locked
  )
  update public.booking_measurement_outbox o set status = 'suppressed',
    claimed_at = null, next_attempt_at = null,
    last_error = case when event_name = 'deposit_paid'
      then 'deposit_send_outcome_unknown' else 'request_send_outcome_unknown' end
  from stale where o.id = stale.id;

  return query
  with due as (
    select o.id, o.status from public.booking_measurement_outbox o
    where o.provider = 'google_data_manager' and o.is_test = false
      and o.canonical_event_version = 2
      and o.event_key = 'booking:' || o.booking_id::text || ':' || o.event_name
      and o.occurred_at <= now() and o.created_at <= now()
      and (o.next_attempt_at is null or o.next_attempt_at <= now())
      and (
        (o.event_name = 'booking_request_submitted'
          and o.occurred_at >= p_since and o.created_at >= p_since
          and o.payment_type is null and o.payment_external_id is null
          and o.amount_pence is null and o.currency is null)
        or (o.event_name = 'deposit_paid'
          and o.occurred_at >= p_deposit_since and o.created_at >= p_deposit_since
          and o.amount_pence = 3000 and o.currency = 'gbp'
          and ((o.payment_type = 'stripe_deposit' and o.payment_external_id ~ '^cs_live_[A-Za-z0-9_-]{1,191}$')
            or (o.payment_type = 'bank_transfer_deposit' and o.payment_external_id is null)))
      )
      and (
        (o.status in ('pending','failed') and o.attempts < 8
          and o.submitted_at is null and o.provider_acknowledgement is null
          and case when o.event_name = 'deposit_paid'
            then public.booking_deposit_measurement_eligible(o.id, p_deposit_since)
            else public.booking_click_measurement_eligible(o) end)
        -- Polling a previously submitted job never resends its payload.
        or (o.status = 'submitted'
          and (o.claimed_at is null or o.claimed_at < now() - interval '10 minutes'))
      )
    order by o.created_at, o.id for update skip locked limit least(greatest(p_limit,1),25)
  )
  update public.booking_measurement_outbox o set
    status = case when due.status = 'submitted' then 'submitted' else 'sending' end,
    attempts = o.attempts + case when due.status = 'submitted' then 0 else 1 end,
    status_checks = o.status_checks + case when due.status = 'submitted' then 1 else 0 end,
    claimed_at = now(),
    last_error = case when due.status = 'submitted' then o.last_error else null end
  from due where o.id = due.id returning o.*;
end $$;
revoke all on function public.claim_booking_request_and_deposit_measurements(timestamptz,timestamptz,integer)
  from public,anon,authenticated;
grant execute on function public.claim_booking_request_and_deposit_measurements(timestamptz,timestamptz,integer)
  to service_role;
