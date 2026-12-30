-- Private staff quotations. One issued PDF is frozen in the same atomic update
-- as its document, so a preview/download/email can never substitute a later draft.
begin;

create table public.crm_quotations (
  id uuid primary key default gen_random_uuid(),
  serial_number bigint generated always as identity unique,
  booking_id uuid references public.bookings(id) on delete set null,
  request_id uuid references public.contact_enquiries(id) on delete set null,
  booking_ref text,
  revised_from_id uuid unique references public.crm_quotations(id),
  creation_fingerprint text,
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  status text not null default 'draft'
    check (status in ('draft', 'issued', 'sending', 'sent', 'send_uncertain', 'accepted', 'superseded')),
  revision integer not null default 1 check (revision > 0),
  issued_pdf text check (length(issued_pdf) between 1 and 3000000),
  created_by uuid not null,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  issued_at timestamptz,
  send_attempted_at timestamptz,
  sent_at timestamptz,
  accepted_at timestamptz,
  accepted_option integer,
  check (booking_id is null or request_id is null),
  check ((status = 'draft') = (issued_pdf is null)),
  check ((status = 'draft') = (issued_at is null)),
  check ((status = 'accepted') = (accepted_at is not null and accepted_option is not null))
);
create index crm_quotations_created on public.crm_quotations (created_at desc, id desc);
create index crm_quotations_booking on public.crm_quotations (booking_id) where booking_id is not null;
create index crm_quotations_request on public.crm_quotations (request_id) where request_id is not null;
alter table public.crm_quotations enable row level security;
revoke all on public.crm_quotations from public, anon, authenticated;
revoke all on sequence public.crm_quotations_serial_number_seq from public, anon, authenticated;
grant select, insert, update on public.crm_quotations to service_role;
grant usage, select on sequence public.crm_quotations_serial_number_seq to service_role;

-- One row lock serialises revise against send/accept, and keeps the original
-- retrievable. A duplicate revision request opens the one existing successor.
create function public.revise_crm_quotation(p_id uuid, p_revision integer, p_actor uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  source public.crm_quotations%rowtype;
  new_id uuid;
begin
  select * into source from public.crm_quotations where id = p_id for update;
  if not found then return null; end if;
  if source.status = 'superseded' then
    select id into new_id from public.crm_quotations where revised_from_id = p_id;
    return new_id;
  end if;
  if source.revision <> p_revision or source.status not in ('issued', 'sent', 'send_uncertain') then return null; end if;
  update public.crm_quotations
    set status = 'superseded', revision = revision + 1, updated_at = now(), updated_by = p_actor where id = p_id;
  insert into public.crm_quotations (booking_id, request_id, booking_ref, revised_from_id, document, created_by, updated_by)
    values (source.booking_id, source.request_id, source.booking_ref, source.id, source.document, p_actor, p_actor)
    returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.revise_crm_quotation(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.revise_crm_quotation(uuid, integer, uuid) to service_role;
commit;
