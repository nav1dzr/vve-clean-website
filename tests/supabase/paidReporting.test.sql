-- Synthetic isolated database only, after the measurement migrations.
-- The fixture needs an empty bookings stub (see docs/PHASE-6-VERIFICATION.md).
begin;
create temporary table reporting_check(result text);
do $$
declare
  scenario text;
  bid uuid;
  staff text := 'admin:11111111-1111-4111-8111-111111111111';
  amount integer;
  kind text;
  checkout text;
  ads integer;
  ga integer;
  dispatched integer;
  analytics_row public.booking_ga4_measurement_outbox;
  cutoff timestamptz := now() - interval '1 hour';
  valid boolean;
begin
  if exists (select 1 from public.bookings) then raise exception 'requires empty local fixture'; end if;
  if has_function_privilege('anon','public.booking_ga4_purchase_eligible(uuid,timestamptz,integer)','execute')
    or has_function_privilege('authenticated','public.booking_ga4_purchase_eligible(uuid,timestamptz,integer)','execute')
    or not has_function_privilege('service_role','public.booking_ga4_purchase_eligible(uuid,timestamptz,integer)','execute')
    then raise exception 'incorrect permissions'; end if;

  foreach scenario in array array['card','bank','invoice','link','no_deposit','unconfirmed',
    'wrong_amount','superseded','outside_hold','unmatched','test_checkout','test_booking',
    'analytics_only','ads_only','withdrawn','refund','cancelled','no_click','review'] loop
    bid := gen_random_uuid();
    amount := case when scenario = 'wrong_amount' then 18574 else 3000 end;
    kind := case scenario when 'bank' then 'manual_deposit' when 'invoice' then 'invoice'
      when 'link' then 'payment_link' else 'deposit' end;
    checkout := case scenario when 'test_checkout' then 'cs_test_' when 'bank' then 'bank-deposit:'||bid::text||':'
      else 'cs_live_' end || 'synthetic' || scenario;
    insert into public.bookings(id, request_key, status,payment_status,deposit_amount,gclid,
        measurement_advertising_consent,measurement_consent_recorded_at,measurement_consent_version,
        measurement_is_test,ga4_context)
    values (bid,gen_random_uuid(),'new','pending_payment',0,
      case when scenario not in ('analytics_only','no_click') then 'syntheticclick' end,
      scenario <> 'analytics_only',now()-interval '20 minutes','2026-07-14',scenario = 'test_booking',
      case when scenario <> 'ads_only' then jsonb_build_object('mode','live','analytics',true,
        'client_id','123.456','measurement_id','G-TEST1234','consent_recorded_at',now()-interval '20 minutes',
        'consent_version','2026-07-14','captured_at',now()-interval '19 minutes') end);

    if scenario='card' then
      update public.bookings set ga4_context=ga4_context where id=bid;
      if (select count(*) from public.booking_measurement_outbox where booking_id=bid and event_name='booking_request_submitted' and status='pending')<>1
      or (select count(*) from public.booking_ga4_measurement_outbox where booking_id=bid and event_name='booking_request_submitted' and status='pending')<>1
      or exists(select from public.booking_measurement_outbox where event_name='deposit_paid') then
        raise exception 'request not segregated'; end if;
    end if;
    insert into public.booking_journeys(booking_id,revision,offer_version,state,paid_pence,snapshot)
      values(bid,4,case when scenario='superseded' then 2 else 1 end,'offered',0,
        jsonb_build_object('paymentPlan',case when scenario='no_deposit' then 'no_deposit' else 'deposit_after_agreement' end));
    insert into public.booking_journey_events(booking_id,revision,actor,event_type,details,created_at) values
      (bid,1,staff,'agreement_sent',jsonb_build_object('changes',jsonb_build_object('state','offered','offer_version',1,
        'snapshot',jsonb_build_object('paymentPlan','deposit_after_agreement'),
        'hold_until',now()+case when scenario='outside_hold' then interval '-1 second' else interval '45 minutes' end)),
        now()-interval '5 minutes'),
      (bid,2,'customer','checkout_reserved','{"changes":{"checkout_kind":"deposit"}}',now()-interval '4 minutes'),
      (bid,3,'system','checkout_ready',jsonb_build_object('changes',jsonb_build_object('checkout_id',
        case when scenario='unmatched' then 'cs_live_unrelated' else checkout end)),now()-interval '3 minutes'),
      (bid,4,case when scenario='bank' then staff else 'stripe' end,
        case when scenario='bank' then 'bank_deposit_received' else 'stripe_payment_received' end,
        jsonb_build_object('changes',jsonb_build_object('state','confirmed','paid_pence',amount),
          'booking_changes',jsonb_build_object('payment_status','paid')),now());

    if scenario <> 'no_deposit' then
      insert into public.booking_journey_payments(external_id,booking_id,kind,amount_pence,currency,created_at)
        select checkout,bid,kind,amount,'gbp',now()-interval '1 minute' from generate_series(1,2)
        on conflict (external_id) do nothing;
    end if;
    update public.booking_journeys set state=case scenario when 'review' then 'payment_review' when 'unconfirmed' then 'offered'
      else 'confirmed' end, paid_pence=case when scenario='no_deposit' then 0 else amount end where booking_id=bid;
    update public.bookings set status='confirmed',payment_status='paid',deposit_amount=amount/100.0 where id=bid;
    set constraints all immediate;
    set constraints all deferred;

    if scenario='refund' then
      insert into public.booking_journey_payments(external_id,booking_id,kind,amount_pence,currency)
        values('refund_synthetic',bid,'refund',3000,'gbp');
    elsif scenario='withdrawn' then
      update public.bookings set measurement_consent_withdrawn_at=now() where id=bid;
    elsif scenario='cancelled' then
      update public.booking_journeys set state='cancelled' where booking_id=bid;
    end if;

    select count(*) into ads from public.claim_booking_request_and_deposit_measurements(cutoff,cutoff,100)
      where event_name='deposit_paid' and booking_id=bid;
    select count(*) into dispatched from public.claim_booking_request_and_deposit_measurements(cutoff,cutoff,100)
      where event_name='deposit_paid' and booking_id=bid;
    if ads <> (scenario in ('card','bank','ads_only'))::integer or dispatched<>0 then
      raise exception 'unexpected Ads counts for %: %, %',scenario,ads,dispatched; end if;

    ga := 0;
    for analytics_row in select * from public.claim_booking_ga4_measurements('live',100)
        where event_name='purchase' and booking_id=bid loop
      valid := public.booking_ga4_purchase_eligible(analytics_row.id,analytics_row.claimed_at,analytics_row.attempts);
      if valid then ga := ga+1; end if;
      if public.booking_ga4_purchase_eligible(analytics_row.id,analytics_row.claimed_at,analytics_row.attempts+1)
        then raise exception 'stale claim accepted'; end if;
    end loop;
    if ga <> (scenario in ('card','bank','analytics_only','no_click'))::integer then
      raise exception 'unexpected GA4 count for %: %',scenario,ga; end if;
    insert into reporting_check values (concat_ws('|', 'PROOF', scenario, ads, ga, dispatched));
    if exists(select from public.claim_booking_ga4_measurements('live',100)
        where event_name='purchase' and booking_id=bid) then raise exception 'GA4 double claim'; end if;
  end loop;
end $$;
select result from reporting_check;
rollback;
