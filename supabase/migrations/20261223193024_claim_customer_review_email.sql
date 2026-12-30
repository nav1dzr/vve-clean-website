-- A review request can be composed in several tabs or by several staff.
-- Serialise the history check and the claim, never the mail delivery.
begin;
create or replace function public.claim_customer_review_email(
  p_customer_id uuid, p_draft_id uuid, p_recipient text, p_content_hash text,
  p_review_url text, p_previous_review_id uuid
) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  latest record;
  claimed_id uuid;
begin
  if nullif(btrim(p_review_url), '') is null then return 'changed'; end if;
  perform 1 from public.customers where id = p_customer_id for update;
  if not found then return 'changed'; end if;

  -- Keep this order identical to latestReviewAttempt. Under READ COMMITTED
  -- the following statement sees the previous lock holder's committed claim.
  select id, status, attempted_at into latest
    from public.customer_emails
    where customer_id = p_customer_id and status <> 'draft'
      and strpos(body, p_review_url) > 0
    order by attempted_at desc nulls last, created_at desc, id desc limit 1;
  if latest.id = p_draft_id then return 'duplicate'; end if;
  if latest.id is distinct from p_previous_review_id then return 'changed'; end if;
  if latest.status = 'sending' then return 'pending'; end if;

  update public.customer_emails
    set status = 'sending',
      attempted_at = greatest(clock_timestamp(), latest.attempted_at + interval '1 microsecond')
    where id = p_draft_id and customer_id = p_customer_id and status = 'draft'
      and recipient = p_recipient and content_hash = p_content_hash
      and strpos(body, p_review_url) > 0
    returning id into claimed_id;
  if claimed_id is null then return 'changed'; end if;
  return 'claimed';
end;
$$;
revoke all on function public.claim_customer_review_email(uuid,uuid,text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.claim_customer_review_email(uuid,uuid,text,text,text,uuid) to service_role;
commit;
