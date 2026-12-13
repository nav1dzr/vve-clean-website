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
--
-- Additive and backward compatible: the functions keep their signatures and
-- grants, no table or row is changed, and the outbox event keys are unchanged.
--
-- Rollback: re-run the two function and trigger definitions from
-- 20260924120000_booking_measurement_canonical_events.sql (deposit_paid) and
-- 20261004120000_booking_ga4_measurement.sql (purchase), which restore the
-- immediate triggers without the confirmed-state check.

create or replace function public.queue_verified_deposit_measurement()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind not in ('deposit','manual_deposit') or new.amount_pence <= 0 then return new; end if;
  if new.kind='deposit'
    and new.external_id !~ '^cs_[A-Za-z0-9_-]{1,196}$' then return new; end if;
  if not exists (
    select 1 from public.booking_journeys j
    where j.booking_id = new.booking_id and j.state = 'confirmed'
  ) then return new; end if;
  perform public.queue_booking_measurement(
    new.booking_id,
    'deposit_paid',
    'booking:' || new.booking_id::text || ':deposit_paid',
    new.created_at,
    case when new.kind='deposit'
      and new.external_id ~ '^cs_[A-Za-z0-9_-]{1,196}$'
      then new.external_id else null end,
    new.amount_pence,
    new.currency,
    case when new.kind='deposit' then 'stripe_deposit' else 'bank_transfer_deposit' end
  );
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
  if new.kind not in ('deposit','manual_deposit') or new.amount_pence <= 0 then return new; end if;
  if new.kind='deposit' and new.external_id !~ '^cs_[A-Za-z0-9_-]{1,196}$' then return new; end if;
  if not exists (
    select 1 from public.booking_journeys j
    where j.booking_id = new.booking_id and j.state = 'confirmed'
  ) then return new; end if;
  perform public.queue_booking_ga4_measurement(
    new.booking_id,'purchase',new.amount_pence,new.currency,new.created_at,
    new.kind='deposit' and new.external_id like 'cs_test_%'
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
