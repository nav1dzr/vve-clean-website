-- Forward only. No historical matching, new conversion event or worker switch.
-- Only CRM's existing one-enquiry/one-booking path has the same UUID, manual
-- source, sourceEnquiryId and matching contact. Never copy an email or hash.
create or replace function public.apply_enquiry_attribution()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  a jsonb;
  received timestamptz;
  consented timestamptz;
  touched timestamptz;
  field text;
  iso_pattern constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$';
begin
  if new.request_key is not null or new.first_source is distinct from 'admin_manual'
    or new.quote_config->>'sourceEnquiryId' is distinct from new.id::text
    then return new; end if;

  if tg_op='UPDATE' then
    if new.measurement_consent_withdrawn_at is not null or new.measurement_is_test then
      new.measurement_advertising_consent := false;
      new.gclid := null; new.gbraid := null; new.wbraid := null;
      new.utm_source := null; new.utm_medium := null; new.utm_campaign := null;
      new.utm_content := null; new.utm_term := null; new.landing_page := null;
      new.last_source := 'admin_manual'; new.attribution_first_touch_at := null;
    end if;
    return new;
  end if;

  if new.measurement_is_test is distinct from false or new.measurement_consent_withdrawn_at is not null
    or new.measurement_advertising_consent or new.status is distinct from 'new'
    or new.payment_status is distinct from 'pending_payment' or new.deposit_amount is distinct from 0
    or nullif(btrim(new.email),'') is null then return new; end if;

  -- The lock serialises concurrent retry/withdrawal against draft creation.
  select e.attribution, e.created_at into a, received from public.contact_enquiries e
    where e.id = new.id and lower(btrim(e.email)) = lower(btrim(new.email))
    for share;
  if not found or a->'schema_version' is distinct from '1'::jsonb
    or a#>'{measurement_consent,advertising}' is distinct from 'true'::jsonb
    or a#>>'{measurement_consent,version}' is distinct from '2026-07-14'
    or a#>'{measurement_consent,withdrawn_at}' is not null
    or a ?| array['measurement_is_test','measurement_consent_withdrawn_at']
    or coalesce(a#>>'{measurement_consent,recorded_at}','') !~ iso_pattern
    or coalesce(a->>'first_touch_at','') !~ iso_pattern
    then return new; end if;
  consented := (a#>>'{measurement_consent,recorded_at}')::timestamptz;
  touched := (a->>'first_touch_at')::timestamptz;
  if consented > least(received + interval '60 seconds', now())
    or touched > least(received + interval '60 seconds', now())
    or touched <= received - interval '30 days' or touched <= now() - interval '90 days'
    or received > now() or num_nonnulls(a->>'gclid',a->>'gbraid',a->>'wbraid') > 1
    then return new; end if;
  foreach field in array array['gclid','gbraid','wbraid','first_source','last_source',
      'utm_source','utm_medium','utm_campaign','utm_content','utm_term'] loop
    if a ? field and (jsonb_typeof(a->field) <> 'string'
      or a->>field !~ '^[A-Za-z0-9._~-]{1,200}$'
      or a->>field ~ '^(44|0)[0-9]{9,12}$'
      or (field in ('gclid','gbraid','wbraid') and a->>field ~ '^[0-9]+$'))
      then return new; end if;
  end loop;
  if a ? 'landing_page' and (a->>'landing_page' !~ '^/([a-z][a-z0-9-]{0,97}(/[a-z][a-z0-9-]{0,97})?/?|)$'
    or a->>'landing_page' ~ '/(manage-booking|booking-management|manage|admin|confirmation|booking-confirmation|payment|invoice)(/|$)|[0-9]{7,}|[a-f0-9]{8}-[a-f0-9]{4}-')
    then return new; end if;

  -- first_source is a CRM behaviour flag. Never turn this draft into a web
  -- request by setting request_key, or give it a GA4 identity.
  new.last_source := coalesce(a->>'last_source',a->>'first_source','admin_manual');
  new.landing_page := a->>'landing_page';
  new.utm_source := a->>'utm_source'; new.utm_medium := a->>'utm_medium';
  new.utm_campaign := a->>'utm_campaign'; new.utm_content := a->>'utm_content';
  new.utm_term := a->>'utm_term';
  new.attribution_first_touch_at := touched;
  new.measurement_advertising_consent := true;
  new.measurement_consent_version := a#>>'{measurement_consent,version}';
  new.measurement_consent_recorded_at := consented;
  new.gclid := a->>'gclid'; new.gbraid := a->>'gbraid'; new.wbraid := a->>'wbraid';
  return new;
exception when invalid_datetime_format or datetime_field_overflow then
  -- A damaged source must not prevent staff creating a draft.
  return new;
end $$;
revoke all on function public.apply_enquiry_attribution() from public, anon, authenticated;
drop trigger if exists apply_enquiry_attribution on public.bookings;
create trigger apply_enquiry_attribution
  before insert or update of measurement_consent_withdrawn_at, measurement_is_test on public.bookings
  for each row execute function public.apply_enquiry_attribution();

-- A denied retry after conversion suppresses pending work using the existing
-- consent RPC. Withdrawing directly on the booking also clears its source.
-- AFTER triggers see the changed row and therefore cannot bounce recursively.
create or replace function public.clear_linked_enquiry_attribution()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name='bookings' then
    if new.request_key is null and new.first_source='admin_manual'
       and new.quote_config->>'sourceEnquiryId'=new.id::text then
      update public.contact_enquiries set attribution='{}'::jsonb
        where id=new.id and attribution <> '{}'::jsonb;
    end if;
  elsif exists (select 1 from public.bookings b where b.id=new.id
    and b.request_key is null and b.first_source='admin_manual'
    and b.quote_config->>'sourceEnquiryId'=b.id::text
    and b.measurement_advertising_consent and b.measurement_consent_withdrawn_at is null
    and b.attribution_first_touch_at is not null) then
    perform public.withdraw_booking_measurement_consent(new.id);
  end if;
  return new;
end $$;
revoke all on function public.clear_linked_enquiry_attribution() from public, anon, authenticated;
drop trigger if exists clear_booking_enquiry_attribution on public.bookings;
create trigger clear_booking_enquiry_attribution
  after update of measurement_consent_withdrawn_at, measurement_is_test on public.bookings
  for each row when (new.measurement_consent_withdrawn_at is not null or new.measurement_is_test)
  execute function public.clear_linked_enquiry_attribution();
drop trigger if exists clear_enquiry_booking_attribution on public.contact_enquiries;
create trigger clear_enquiry_booking_attribution
  after update of attribution on public.contact_enquiries
  for each row when (old.attribution <> '{}'::jsonb and new.attribution='{}'::jsonb)
  execute function public.clear_linked_enquiry_attribution();

-- Extend the existing scheduled cleanup. No new scheduler or backfill.
-- Expiry keeps CRM's manual workflow marker and never restarts on conversion.
create or replace function public.purge_expired_booking_measurement()
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.bookings set gclid=null,gbraid=null,wbraid=null,
    first_source=case when first_source='admin_manual' then 'admin_manual' end,
    last_source=case when first_source='admin_manual' then 'admin_manual' end,
    utm_source=null,utm_medium=null,utm_campaign=null,
    utm_content=null,utm_term=null,landing_page=null,attribution_first_touch_at=null,
    measurement_email_sha256=null,measurement_phone_sha256=null
    where attribution_first_touch_at is not null
      and attribution_first_touch_at <= now() - interval '90 days';
  update public.contact_enquiries set attribution='{}'::jsonb
    where attribution <> '{}'::jsonb and (
      attribution->'schema_version' is distinct from '1'::jsonb
      or attribution#>'{measurement_consent,advertising}' is distinct from 'true'::jsonb
      or least(created_at, public.booking_measurement_retention_origin(attribution,created_at))
         <= now() - interval '90 days');
  update public.booking_measurement_outbox set match_data='{}'::jsonb,
    attribution='{}'::jsonb
    where public.booking_measurement_retention_origin(attribution, created_at)
        <= now() - interval '90 days'
      and (match_data <> '{}'::jsonb or attribution <> '{}'::jsonb);
  delete from public.booking_measurement_outbox
    where status in ('validated','delivered','suppressed') and created_at < now() - interval '400 days';
end $$;
revoke all on function public.purge_expired_booking_measurement() from public, anon, authenticated;
grant execute on function public.purge_expired_booking_measurement() to service_role;
