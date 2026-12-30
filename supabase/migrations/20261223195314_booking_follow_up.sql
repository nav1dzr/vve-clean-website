-- Internal follow-up evidence only. No booking, journey, payment or message writes.
begin;

create table public.booking_follow_ups (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  first_reply_at timestamptz,
  accepted boolean not null default false,
  lost boolean not null default false,
  reason text check (reason in ('price', 'availability', 'alternative', 'plans_changed', 'other')),
  revision integer not null check (revision > 0),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  check (lost or reason is null),
  check (first_reply_at is null or isfinite(first_reply_at))
);

alter table public.booking_follow_ups enable row level security;
revoke all on public.booking_follow_ups from public, anon, authenticated, service_role;
grant select, insert, update on public.booking_follow_ups to service_role;

-- One exclusion rule for the queue, detail and weekly cohorts. Never rewrite
-- the older unflagged fixture. Restrict label matching to explicit test markers.
create view public.booking_follow_up_candidates with (security_invoker = true) as
select b.id, b.booking_ref, b.created_at, b.service_date, b.status, b.payment_status, b.deposit_amount,
       case when b.first_source = 'admin_manual' and b.request_key is null
            then b.quote_config->>'manualPaymentPlan' end as manual_plan,
       f.first_reply_at, coalesce(f.accepted, false) as accepted, coalesce(f.lost, false) as lost,
       f.reason, coalesce(f.revision, 0) as revision
from public.bookings b
left join public.booking_follow_ups f on f.booking_id = b.id
where b.measurement_is_test is false
  and coalesce(upper(trim(b.booking_ref)), '') <> 'E81AA210926'
  and coalesce(b.booking_ref, '') !~* '^(VVE[-_ ])?TEST([-_ ]|$)'
  and coalesce(b.full_name, '') !~* '^\s*((VVE|STAFF)[-_ ])?TEST( ONLY| BOOKING| RECORD| CUSTOMER| REQUEST| DO NOT ATTEND|$)'
  and coalesce(b.notes, '') !~* '^\s*((VVE|STAFF)[-_ ])?TEST([-_ ](ONLY|BOOKING|RECORD|REQUEST|DO NOT ATTEND|[0-9]+)|$)'
  and not exists (
    select 1 from public.booking_journey_payments p
    where p.booking_id = b.id and starts_with(p.external_id, 'cs_test_')
  );

revoke all on public.booking_follow_up_candidates from public, anon, authenticated, service_role;
grant select on public.booking_follow_up_candidates to service_role;

-- Edits are conditional on the last revision seen by this staff member.
-- Read-only detail uses the same view. Neither path creates an empty record.
create function public.save_booking_follow_up(
  p_booking_id uuid, p_admin_id uuid, p_revision integer, p_first_reply_at timestamptz,
  p_accepted boolean, p_lost boolean, p_reason text
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  candidate public.booking_follow_up_candidates%rowtype;
  saved_revision integer;
begin
  if not exists (select 1 from public.admin_users where id = p_admin_id) then
    raise insufficient_privilege;
  end if;
  select * into strict candidate from public.booking_follow_up_candidates where id = p_booking_id;
  if p_revision is distinct from candidate.revision then
    raise exception 'follow_up_changed' using errcode = 'PT409';
  end if;
  if p_first_reply_at > now() or p_first_reply_at < date_trunc('minute', candidate.created_at)
     or (p_lost and (candidate.status in ('confirmed', 'scheduled', 'in_progress', 'rescheduled', 'completed')
        or exists (select 1 from public.booking_journeys where booking_id = p_booking_id
          and state in ('confirmed', 'change_pending', 'completed', 'payment_review')))) then
    raise check_violation;
  end if;
  if p_revision = 0 then
    insert into public.booking_follow_ups (booking_id, first_reply_at, accepted, lost, reason, revision, updated_by)
      values (p_booking_id, p_first_reply_at, p_accepted, p_lost, p_reason, 1, p_admin_id)
      on conflict (booking_id) do nothing returning revision into saved_revision;
  else
    update public.booking_follow_ups set first_reply_at = p_first_reply_at, accepted = p_accepted,
      lost = p_lost, reason = p_reason, updated_by = p_admin_id, updated_at = now(), revision = revision + 1
      where booking_id = p_booking_id and revision = p_revision returning revision into saved_revision;
  end if;
  if saved_revision is null then
    raise exception 'follow_up_changed' using errcode = 'PT409';
  end if;
  return saved_revision;
end $$;

revoke all on function public.save_booking_follow_up(uuid,uuid,integer,timestamptz,boolean,boolean,text)
  from public, anon, authenticated;
grant execute on function public.save_booking_follow_up(uuid,uuid,integer,timestamptz,boolean,boolean,text)
  to service_role;

-- Cohort by London Monday of request creation, including this partial week.
-- One row per booking, irrespective of revisions. Milestones can overlap.
-- A paid deposit requires a confirmation at settlement, never a checkout,
-- invoice, balance payment, no-deposit confirmation or late payment review.
create function public.weekly_booking_follow_up()
returns table (week_start date, saved bigint, offered bigint, accepted bigint, paid bigint,
               replied bigint, confirmed bigint, lost bigint, unknown bigint)
language sql stable security invoker set search_path = '' as $$
  with bounds as (
    select date_trunc('week', now() at time zone 'Europe/London')::date as monday
  ), weeks as (
    select monday - n * 7 as start_day from bounds cross join generate_series(0, 7) n
  ), cohort as (
    select b.id, date_trunc('week', b.created_at at time zone 'Europe/London')::date as start_day,
      b.first_reply_at, b.accepted, b.lost,
      coalesce(j.state, b.status) in ('confirmed', 'change_pending', 'completed', 'scheduled',
        'rescheduled', 'in_progress') as confirmed,
      exists (select 1 from public.booking_journey_events e
        where e.booking_id = b.id and e.event_type = 'agreement_sent') as offered,
      exists (select 1 from public.booking_journey_events e
        where e.booking_id = b.id and e.event_type in ('stripe_payment_received', 'bank_deposit_received')
          and e.details #>> '{changes,state}' = 'confirmed'
          and e.details #>> '{booking_changes,payment_status}' = 'paid'
          and e.details #>> '{changes,paid_pence}' = '3000'
          and exists (select 1 from public.booking_journey_payments p
            where p.booking_id = b.id and p.kind in ('deposit', 'manual_deposit')
              and p.currency = 'gbp' and p.amount_pence = 3000)) as paid
    from public.booking_follow_up_candidates b
    cross join bounds
    left join public.booking_journeys j on j.booking_id = b.id
    where b.created_at >= ((bounds.monday - 49)::timestamp at time zone 'Europe/London')
      and b.created_at <= now()
  )
  select w.start_day, count(c.id), count(*) filter (where c.offered), count(*) filter (where c.accepted),
    count(*) filter (where c.paid), count(c.first_reply_at), count(*) filter (where c.confirmed),
    count(*) filter (where c.lost and c.confirmed is not true),
    count(c.id) filter (where not c.lost and c.confirmed is not true)
  from weeks w left join cohort c using (start_day)
  group by w.start_day order by w.start_day desc
$$;

revoke all on function public.weekly_booking_follow_up() from public, anon, authenticated;
grant execute on function public.weekly_booking_follow_up() to service_role;

commit;
