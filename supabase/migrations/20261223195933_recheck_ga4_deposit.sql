-- Install before the worker. No backfill, billing changes or additional events.
-- Validate the actual payment at send time, even after a retry. Analytics consent
-- is separate from Ads consent, so a click ID is deliberately not required.
create or replace function public.booking_ga4_purchase_eligible(
  p_outbox_id uuid, p_claimed_at timestamptz, p_attempt integer
) returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.booking_ga4_measurement_outbox o
    join public.bookings b on b.id = o.booking_id
    join public.booking_journey_payments p on p.booking_id = o.booking_id
      and p.amount_pence = o.amount_pence and p.currency = o.currency
      and p.created_at = o.occurred_at
    where o.id = p_outbox_id and o.status = 'sending'
      and o.claimed_at = p_claimed_at and o.attempts = p_attempt
      and o.event_name = 'purchase' and o.event_key = 'booking:' || o.booking_id::text || ':purchase'
      and not o.is_test and not b.measurement_is_test and b.measurement_consent_withdrawn_at is null
      and o.analytics_context->'analytics' = 'true'::jsonb and b.ga4_context->'analytics' = 'true'::jsonb
      and o.analytics_context->>'client_id' = b.ga4_context->>'client_id'
      and o.analytics_context->>'measurement_id' = b.ga4_context->>'measurement_id'
      and o.mode = b.ga4_context->>'mode'
      and ((p.kind = 'deposit' and starts_with(p.external_id, 'cs_live_')) or p.kind = 'manual_deposit')
      and public.booking_deposit_matches_agreement(p, o.created_at)
  )
$$;
revoke all on function public.booking_ga4_purchase_eligible(uuid,timestamptz,integer)
  from public,anon,authenticated;
grant execute on function public.booking_ga4_purchase_eligible(uuid,timestamptz,integer)
  to service_role;
