-- Extend the existing enquiry link guard to cover a draft created as a test
-- and a genuine draft subsequently identified as a staff test. A test marker
-- is not a customer withdrawal. Do not set a withdrawal date or requeue work.
create or replace function public.clear_linked_enquiry_attribution()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name='bookings' then
    if new.request_key is null and new.first_source='admin_manual'
       and new.quote_config->>'sourceEnquiryId'=new.id::text then
      update public.contact_enquiries set attribution='{}'::jsonb
        where id=new.id and attribution <> '{}'::jsonb;
      if new.measurement_is_test then
        -- Preserve the provider's last known outcome for previously sent
        -- rows. Once marked, a snapshot cannot be revived by unmarking.
        update public.booking_measurement_outbox set
          is_test=true, attribution='{}'::jsonb, match_data='{}'::jsonb
          where booking_id=new.id;
        update public.booking_measurement_outbox set
          status='suppressed', claimed_at=null, last_error='test_record'
          where booking_id=new.id and status in ('pending','failed','sending');
      end if;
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
  after insert or update of measurement_consent_withdrawn_at, measurement_is_test on public.bookings
  for each row when (new.measurement_consent_withdrawn_at is not null or new.measurement_is_test)
  execute function public.clear_linked_enquiry_attribution();
