-- Disposable database only, with booking, CRM, enquiry and measurement migrations.
-- No provider calls. Roll back the queue and every synthetic booking.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  boundary timestamptz := now() - interval '90 days';
  cutoff timestamptz := now() - interval '100 days';
  recent uuid := gen_random_uuid();
  legacy uuid := gen_random_uuid();
  original uuid := gen_random_uuid();
  request_id uuid;
  row_data public.booking_measurement_outbox;
begin
  if exists(select 1 from public.bookings) or exists(select 1 from public.contact_enquiries)
    or exists(select 1 from public.booking_measurement_outbox) then
    raise exception 'Disposable database required';
  end if;
  assert not has_function_privilege('anon',
    'public.booking_measurement_in_retention(public.booking_measurement_outbox)','execute');
  assert not has_function_privilege('authenticated',
    'public.booking_measurement_in_retention(public.booking_measurement_outbox)','execute');

  foreach request_id in array array[legacy, original, recent] loop
    insert into public.bookings(id, request_key, created_at, deposit_amount, first_source, utm_medium, gclid,
      measurement_advertising_consent, measurement_consent_version, measurement_consent_recorded_at,
      attribution_first_touch_at, measurement_email_sha256, measurement_phone_sha256)
      values(request_id,gen_random_uuid(),
        case request_id when legacy then boundary when recent then boundary+interval '1 second' else now() end,
        0,'google-ads','cpc','synthetic-click',true,'2026-07-14',boundary-interval '1 day',
        case when request_id=original then boundary end,repeat('a',64),repeat('b',64));
    select * into strict row_data from public.booking_measurement_outbox where booking_id=request_id;
    assert row_data.status='pending' and row_data.attribution ? 'gclid' and row_data.match_data ? 'email_sha256';
    assert public.booking_click_measurement_eligible(row_data)=(request_id=recent);
  end loop;
  -- Later events and missing snapshot timestamps cannot restart the window.
  perform public.queue_booking_measurement(legacy,'booking_request_qualified','fixture:legacy',now());
  update public.booking_measurement_outbox set status='submitted', submitted_at=now(),
    provider_acknowledgement='synthetic-receipt' where event_key='fixture:legacy';
  update public.booking_measurement_outbox set attribution=attribution-'first_touch_at'
    where booking_id=original;
  -- Check all claim paths before the scheduler has had a chance to run.
  select * into strict row_data from public.claim_booking_request_and_deposit_measurements(cutoff,cutoff,10);
  assert row_data.booking_id=recent and row_data.status='sending';
  assert not exists(select 1 from public.claim_booking_request_measurements(cutoff,10));
  select * into strict row_data from public.claim_booking_measurements(10);
  assert row_data.event_key='fixture:legacy' and row_data.status='submitted', 'Receipt checks only';
  perform public.purge_expired_booking_measurement();
  perform public.purge_expired_booking_measurement();
  assert (select count(*) from public.bookings where id in (legacy,original)
    and num_nonnulls(gclid,utm_medium,first_source,measurement_email_sha256,measurement_phone_sha256,
      attribution_first_touch_at,measurement_consent_withdrawn_at)=0
    and status='new' and deposit_amount=0 and payment_status='pending_payment')=2;
  assert (select count(*) from public.booking_measurement_outbox where booking_id in (legacy,original)
    and match_data='{}' and attribution='{}' and status='suppressed' and last_error='measurement_expired')=2;
  assert exists(select 1 from public.booking_measurement_outbox where event_key='fixture:legacy'
    and status='submitted' and provider_acknowledgement='synthetic-receipt' and match_data='{}' and attribution='{}');
  assert exists(select 1 from public.bookings where id=recent and gclid='synthetic-click');
  assert exists(select 1 from public.booking_measurement_outbox where booking_id=recent
    and status='sending' and attribution ? 'gclid');
end $test$;
rollback;
