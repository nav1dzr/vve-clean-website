-- Scratch database only, with the booking, enquiry and measurement migrations.
-- No real email, provider request or payment is made. The last test calls the
-- scheduled purge, so the fixture explicitly refuses a non-empty database.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  req uuid;
  unconverted uuid := gen_random_uuid();
  grant_data jsonb;
  source jsonb;
  stamp text := to_char((now() - interval '1 hour') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  stale text := to_char((now() - interval '91 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  boundary timestamptz := now() - interval '90 days';
  current_row public.bookings;
  scenario text;
  prior_status text;
begin
  if exists (select 1 from public.bookings) or exists (select 1 from public.contact_enquiries)
     or exists (select 1 from public.booking_measurement_outbox)
     or exists (select 1 from public.booking_ga4_measurement_outbox) then
    raise exception 'Disposable database required';
  end if;
  grant_data := jsonb_build_object('schema_version',1,'first_touch_at',stamp,
    'measurement_consent',jsonb_build_object('advertising',true,'version','2026-07-14','recorded_at',stamp),
    'gclid','synthetic-click','utm_source','google','utm_medium','cpc','utm_campaign','builders',
    'utm_term','cleaning','utm_content','sample','first_source','google-ads','landing_page','/after-builders-cleaning-london');
  foreach scenario in array array['normal','gbraid','wbraid','legacy','declined','bad-version','bad-date','too-old',
    'duplicate-click','private-path','changed-email','test','unlinked','source-withdrawal','booking-withdrawal',
    'marked-test','expiry'] loop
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
    assert current_row.ga4_context is null and not exists(select 1 from public.booking_ga4_measurement_outbox where booking_id=req);
    assert not exists(select 1 from public.booking_measurement_outbox where booking_id=req), 'Draft must create no event';
    if scenario in ('normal','gbraid','wbraid','source-withdrawal','booking-withdrawal','marked-test','expiry') then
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
    if scenario='marked-test' then
      foreach prior_status in array array['pending','failed','sending','delivered'] loop
        perform public.queue_booking_measurement(req,'booking_request_qualified',prior_status||':'||req,now());
        update public.booking_measurement_outbox set status=prior_status
          where booking_id=req and event_key=prior_status||':'||req;
      end loop;
      update public.bookings set measurement_is_test=true where id=req;
      update public.bookings set measurement_is_test=false where id=req;
      assert (select count(*) from public.booking_measurement_outbox where booking_id=req and status='suppressed'
        and is_test and attribution='{}'::jsonb and match_data='{}'::jsonb)=3, 'Pending test data must be erased';
      assert exists(select 1 from public.booking_measurement_outbox where booking_id=req and status='delivered'
        and is_test and attribution='{}'::jsonb and match_data='{}'::jsonb), 'Retain delivery history';
      assert exists(select 1 from public.bookings where id=req and measurement_consent_withdrawn_at is null
        and not measurement_advertising_consent and gclid is null), 'Test marking is not a customer withdrawal';
    end if;
    if scenario in ('test','marked-test') then
      assert exists(select 1 from public.contact_enquiries where id=req and attribution='{}'::jsonb), scenario;
    end if;
    if scenario='expiry' then
      -- The original touch controls expiry. No new 90-day window on conversion
      -- or enqueue. Check a still-unconverted enquiry and a fresh control too.
      insert into public.contact_enquiries(id,request_key,request_fingerprint,full_name,email,message,attribution,marketing_opt_in)
        values (unconverted,gen_random_uuid(),'sample','Synthetic','example@example.invalid','Keep me',
          jsonb_set(grant_data,'{first_touch_at}',to_jsonb(boundary + interval '1 second')),true);
      perform public.purge_expired_booking_measurement();
      assert exists(select 1 from public.contact_enquiries where id=unconverted and attribution ? 'gclid');
      update public.contact_enquiries set attribution=jsonb_set(attribution,'{first_touch_at}',to_jsonb(boundary))
        where id=unconverted;
      update public.bookings set attribution_first_touch_at=boundary where id=req;
      update public.contact_enquiries set attribution=jsonb_set(attribution,'{first_touch_at}',to_jsonb(boundary)) where id=req;
      perform public.queue_booking_measurement(req,'booking_request_qualified','test:'||req,now());
      assert exists(select 1 from public.booking_measurement_outbox where booking_id=req and attribution ? 'gclid');
      perform public.purge_expired_booking_measurement();
      perform public.purge_expired_booking_measurement();
      assert exists(select 1 from public.booking_measurement_outbox where booking_id=req
        and attribution='{}'::jsonb and match_data='{}'::jsonb);
      assert exists(select 1 from public.contact_enquiries where id=unconverted and attribution='{}'::jsonb
        and message='Keep me' and marketing_opt_in);
      assert exists(select 1 from public.contact_enquiries where id=req and attribution='{}'::jsonb and message='Test only');
      assert exists(select 1 from public.bookings where id=req and gclid is null and utm_source is null
        and first_source='admin_manual' and last_source='admin_manual' and measurement_consent_withdrawn_at is null);
      assert exists(select 1 from public.contact_enquiries where attribution->>'gbraid'='synthetic-gbraid');
      assert not exists(select 1 from public.contact_enquiries where attribution->>'gclid'='legacy-no-proof');
    end if;
  end loop;
end $test$;
rollback;
