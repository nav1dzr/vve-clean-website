-- Scratch database only, with the booking, enquiry and measurement migrations.
-- No real email, provider request or payment is made. The last test calls the
-- scheduled purge, so the fixture explicitly refuses a non-empty database.
begin;
do $test$
declare
  req uuid;
  grant_data jsonb;
  source jsonb;
  stamp text := to_char((now() - interval '1 hour') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  stale text := to_char((now() - interval '91 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  current_row public.bookings;
  scenario text;
begin
  if exists (select 1 from public.bookings) or exists (select 1 from public.contact_enquiries)
     or exists (select 1 from public.booking_measurement_outbox) then
    raise exception 'Disposable database required';
  end if;
  grant_data := jsonb_build_object('schema_version',1,'first_touch_at',stamp,
    'measurement_consent',jsonb_build_object('advertising',true,'version','2026-07-14','recorded_at',stamp),
    'gclid','synthetic-click','utm_source','google','utm_medium','cpc','utm_campaign','builders',
    'utm_term','cleaning','utm_content','sample','first_source','google-ads','landing_page','/after-builders-cleaning-london');
  foreach scenario in array array['normal','gbraid','wbraid','legacy','declined','bad-version','bad-date','too-old',
    'duplicate-click','private-path','changed-email','test','unlinked','source-withdrawal','booking-withdrawal','expiry'] loop
    req := gen_random_uuid();
    source := case scenario
      when 'gbraid' then (grant_data - 'gclid') || '{"gbraid":"synthetic-gbraid"}'
      when 'wbraid' then (grant_data - 'gclid') || '{"wbraid":"synthetic-wbraid"}'
      when 'legacy' then '{"gclid":"legacy-no-proof"}'::jsonb
      when 'declined' then jsonb_set(grant_data,'{measurement_consent,advertising}','false')
      when 'bad-version' then jsonb_set(grant_data,'{measurement_consent,version}','"old"')
      when 'bad-date' then jsonb_set(grant_data,'{measurement_consent,recorded_at}','"2026-02-31T09:00:00.000Z"')
      when 'too-old' then jsonb_set(grant_data,'{first_touch_at}',to_jsonb(stale))
      when 'duplicate-click' then grant_data || '{"wbraid":"synthetic-other"}'
      when 'private-path' then grant_data || '{"landing_page":"/manage-booking/private"}'
      else grant_data end;
    insert into public.contact_enquiries(id,request_key,request_fingerprint,full_name,email,message,attribution)
      values (req,gen_random_uuid(),'sample','Synthetic','example@example.invalid','Test only',source);
    insert into public.bookings(id,full_name,email,deposit_amount,first_source,last_source,quote_config,measurement_is_test)
      values (req,'Synthetic',case when scenario='changed-email' then 'different@example.invalid' else 'EXAMPLE@example.invalid' end,
        0,'admin_manual','admin_manual',case when scenario='unlinked' then '{}'::jsonb
          else jsonb_build_object('sourceEnquiryId',req,'manualPaymentPlan','deposit_after_agreement') end,scenario='test')
      returning * into current_row;
    assert current_row.first_source='admin_manual' and current_row.request_key is null;
    assert current_row.measurement_email_sha256 is null and current_row.measurement_phone_sha256 is null;
    assert not exists(select 1 from public.booking_measurement_outbox where booking_id=req), 'Draft must create no event';
    if scenario in ('normal','gbraid','wbraid','source-withdrawal','booking-withdrawal','expiry') then
      assert current_row.measurement_advertising_consent, scenario;
      assert current_row.measurement_consent_recorded_at=stamp::timestamptz and current_row.measurement_consent_version='2026-07-14';
      assert current_row.last_source='google-ads' and current_row.utm_source='google' and current_row.utm_term='cleaning';
      assert current_row.gclid is not distinct from source->>'gclid'
        and current_row.gbraid is not distinct from source->>'gbraid'
        and current_row.wbraid is not distinct from source->>'wbraid';
    else
      assert not current_row.measurement_advertising_consent and current_row.gclid is null and current_row.wbraid is null, scenario;
    end if;

    if scenario in ('source-withdrawal','booking-withdrawal') then
      -- Only create a synthetic waiting row inside this disposable transaction.
      perform public.queue_booking_measurement(req,'booking_request_qualified','test:'||req,now());
      assert exists(select 1 from public.booking_measurement_outbox where booking_id=req and status='pending');
      if scenario='source-withdrawal' then
        update public.contact_enquiries set attribution='{}'::jsonb where id=req;
      else
        perform public.withdraw_booking_measurement_consent(req);
      end if;
      assert exists(select 1 from public.contact_enquiries where id=req and attribution='{}'::jsonb), scenario;
      assert exists(select 1 from public.bookings where id=req and gclid is null and not measurement_advertising_consent
        and measurement_consent_withdrawn_at is not null and first_source='admin_manual'), scenario;
      assert exists(select 1 from public.booking_measurement_outbox where booking_id=req and status='suppressed'
        and attribution='{}'::jsonb and match_data='{}'::jsonb), scenario;
    end if;
    if scenario='expiry' then
      update public.bookings set attribution_first_touch_at=stale::timestamptz where id=req;
      update public.contact_enquiries set attribution=jsonb_set(attribution,'{first_touch_at}',to_jsonb(stale)) where id=req;
      perform public.purge_expired_booking_measurement();
      assert exists(select 1 from public.contact_enquiries where id=req and attribution='{}'::jsonb and message='Test only');
      assert exists(select 1 from public.bookings where id=req and gclid is null and utm_source is null
        and first_source='admin_manual' and last_source='admin_manual' and measurement_consent_withdrawn_at is null);
      assert exists(select 1 from public.contact_enquiries where attribution->>'gbraid'='synthetic-gbraid');
      assert not exists(select 1 from public.contact_enquiries where attribution->>'gclid'='legacy-no-proof');
    end if;
  end loop;
end $test$;
rollback;
