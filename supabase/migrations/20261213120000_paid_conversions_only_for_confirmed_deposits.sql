-- Paid conversions only for deposits that confirm the booking they were taken for.
--
-- A customer can pay through an outdated deposit checkout (an older offer, an
-- expired hold, or a booking that changed). recordJourneyPayment then keeps the
-- money in the payment ledger and moves the journey to payment_review for staff.
-- That payment is not a verified deposit for the agreed job, so it must not
-- create an Ads deposit_paid event or a GA4 purchase.
--
-- apply_booking_journey inserts the ledger row before it writes the new journey
-- state, so the deposit triggers now run at the end of the transaction
-- (deferred constraint triggers) and queue only if the journey is confirmed.
-- A later staff resolution of the review does not create a paid conversion.
-- Apply before 20261216120000. Neither migration enables Ads delivery.
--
-- Additive and backward compatible: the functions keep their signatures and
-- grants, no table or row is changed, and the outbox event keys are unchanged.
--
-- Rollback: re-run the two function and trigger definitions from
-- 20260924120000_booking_measurement_canonical_events.sql (deposit_paid) and
-- 20261004120000_booking_ga4_measurement.sql (purchase), which restore the
-- immediate triggers without the confirmed-state check.

create index if not exists booking_measurement_journey_revision
  on public.booking_journey_events(booking_id, revision);
create index if not exists booking_measurement_journey_payment
  on public.booking_journey_payments(booking_id, kind);

-- Shared by both deferred triggers and the optional Ads delivery recheck.
-- apply_booking_journey records the staff agreement, the checkout ID and
-- the resulting state in revision order. The final payment event and the
-- outbox row use transaction time (now()), unlike Stripe's occurrence time.
-- A later staff override cannot substitute for confirmation at payment.
create or replace function public.booking_deposit_matches_agreement(
  p public.booking_journey_payments, p_queued_at timestamptz
) returns boolean language plpgsql stable security invoker
set search_path = public, pg_temp as $$
declare
  staff_pattern constant text := '^admin:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  return exists (
    select 1
    from public.booking_journeys j
    join public.bookings b on b.id = j.booking_id
    join public.booking_journey_events a on a.booking_id = j.booking_id
    join public.booking_journey_events r on r.booking_id = j.booking_id
    where j.booking_id = p.booking_id and j.state = 'confirmed'
      and j.offer_version > 0 and j.snapshot->>'paymentPlan' = 'deposit_after_agreement'
      and j.customer_request is null and j.paid_pence = p.amount_pence and j.refunded_pence = 0
      and b.status = 'confirmed' and b.payment_status = 'paid'
      and b.deposit_amount * 100 = p.amount_pence
      and p.amount_pence = 3000 and p.currency = 'gbp'
      and a.event_type = 'agreement_sent' and a.actor ~* staff_pattern
      and a.details #>> '{changes,state}' = 'offered'
      and a.details #>> '{changes,offer_version}' = j.offer_version::text
      and a.details #>> '{changes,snapshot,paymentPlan}' = 'deposit_after_agreement'
      and a.revision < r.revision and r.revision <= j.revision
      and r.created_at = p_queued_at
      and r.details #>> '{changes,state}' = 'confirmed'
      and r.details #>> '{changes,paid_pence}' = p.amount_pence::text
      and r.details #>> '{booking_changes,payment_status}' = 'paid'
      and p.created_at >= date_trunc('second', a.created_at)
      and a.details #>> '{changes,hold_until}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
      and isfinite((a.details #>> '{changes,hold_until}')::timestamptz)
      and greatest(p.created_at, r.created_at) < (a.details #>> '{changes,hold_until}')::timestamptz
      and not exists (
        select 1 from public.booking_journey_payments other
        where other.booking_id = p.booking_id and other.external_id <> p.external_id
          and other.kind in ('deposit','manual_deposit','refund')
      )
      and (
        (p.kind = 'deposit' and p.external_id ~ '^cs_(live|test)_[A-Za-z0-9_-]{1,191}$'
          and r.event_type = 'stripe_payment_received' and r.actor = 'stripe'
          and p.external_id = (
            -- Recovered sessions can be seen after settlement. Verify the
            -- customer reservation time instead of the time of recovery.
            select case when c.actor = 'system' and (
              select k.actor = 'customer' and k.details #>> '{changes,checkout_kind}' = 'deposit'
                and p.created_at >= date_trunc('second', k.created_at)
              from public.booking_journey_events k
              where k.booking_id = j.booking_id and k.revision > a.revision and k.revision < c.revision
                and k.event_type = 'checkout_reserved'
              order by k.revision desc limit 1
            ) then c.details #>> '{changes,checkout_id}' end
            from public.booking_journey_events c
            where c.booking_id = j.booking_id and c.revision > a.revision and c.revision < r.revision
              and c.event_type in ('checkout_ready','checkout_recovered')
            order by c.revision desc limit 1
          ))
        or (p.kind = 'manual_deposit'
          and starts_with(p.external_id, 'bank-deposit:' || p.booking_id::text || ':')
          and btrim(substr(p.external_id, length('bank-deposit:' || p.booking_id::text || ':') + 1)) <> ''
          and r.event_type = 'bank_deposit_received' and r.actor ~* staff_pattern)
      )
  );
exception when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
  return false;
end $$;
revoke all on function public.booking_deposit_matches_agreement(public.booking_journey_payments,timestamptz)
  from public, anon, authenticated;

create or replace function public.queue_verified_deposit_measurement()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind not in ('deposit','manual_deposit') then return new; end if;
  if new.kind = 'deposit' and not starts_with(new.external_id, 'cs_live_') then return new; end if;
  if not public.booking_deposit_matches_agreement(new, now()) then return new; end if;
  perform public.queue_booking_measurement(
    new.booking_id,
    'deposit_paid',
    'booking:' || new.booking_id::text || ':deposit_paid',
    new.created_at,
    case when new.kind='deposit' then new.external_id else null end,
    new.amount_pence,
    new.currency,
    case when new.kind='deposit' then 'stripe_deposit' else 'bank_transfer_deposit' end
  );
  return new;
exception when others then
  -- Measurement must never block the underlying payment.
  raise warning 'booking_deposit_enqueue_failed';
  return new;
end $$;

drop trigger if exists queue_verified_deposit_measurement on public.booking_journey_payments;
create constraint trigger queue_verified_deposit_measurement
after insert on public.booking_journey_payments
deferrable initially deferred
for each row execute function public.queue_verified_deposit_measurement();

create or replace function public.queue_booking_ga4_purchase()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind not in ('deposit','manual_deposit') then return new; end if;
  if not public.booking_deposit_matches_agreement(new, now()) then return new; end if;
  perform public.queue_booking_ga4_measurement(
    new.booking_id,'purchase',new.amount_pence,new.currency,new.created_at,
    new.kind='deposit' and starts_with(new.external_id, 'cs_test_')
  );
  return new;
exception when others then
  raise warning 'booking_ga4_purchase_enqueue_failed';
  return new;
end $$;

drop trigger if exists queue_booking_ga4_purchase on public.booking_journey_payments;
create constraint trigger queue_booking_ga4_purchase
after insert on public.booking_journey_payments
deferrable initially deferred
for each row execute function public.queue_booking_ga4_purchase();

revoke all on function public.queue_verified_deposit_measurement(), public.queue_booking_ga4_purchase()
  from public, anon, authenticated;
