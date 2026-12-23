-- Synthetic fixture only. Load the correspondence and claim migrations
-- with isolated customer/admin tables (id uuid primary key) beforehand.
begin;
do $test$
declare
  cid uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  one uuid := gen_random_uuid();
  two uuid := gen_random_uuid();
  three uuid := gen_random_uuid();
  link text := 'https://example.invalid/review';
  recipient_address text := 'test@example.invalid';
  proc regprocedure := 'public.claim_customer_review_email(uuid,uuid,text,text,text,uuid)';
begin
  if current_user <> 'reviewtest' or inet_server_addr() is distinct from '127.0.0.1'::inet then
    raise exception 'Run only on the private local reviewtest fixture';
  end if;
  if has_function_privilege('anon',proc,'execute') or has_function_privilege('authenticated',proc,'execute')
     or not has_function_privilege('service_role',proc,'execute') then
    raise exception 'Wrong claim permissions';
  end if;
  insert into public.customers values (cid),(other);
  insert into public.admin_users values (staff);
  insert into public.customer_emails
    (id,customer_id,created_by,recipient,subject,body,style,content_hash,html_snapshot,text_snapshot)
  select id,cid,staff,recipient_address,'Test',case when id = three then 'Plain text' else link end,'simple','hash','html','text'
    from unnest(array[one,two,three]) id;
  if public.claim_customer_review_email(other,one,recipient_address,'hash',link,null) <> 'changed'
    or public.claim_customer_review_email(cid,one,'different','hash',link,null) <> 'changed'
    or public.claim_customer_review_email(cid,one,recipient_address,'wrong',link,null) <> 'changed'
    or public.claim_customer_review_email(cid,three,recipient_address,'hash',link,null) <> 'changed' then
    raise exception 'Mismatched customer, recipient, snapshot or link allowed';
  end if;
  if public.claim_customer_review_email(cid,one,recipient_address,'hash',link,null) <> 'claimed' then raise exception 'First claim failed'; end if;
  if public.claim_customer_review_email(cid,one,recipient_address,'hash',link,null) <> 'duplicate' then raise exception 'Duplicate failed'; end if;
  if public.claim_customer_review_email(cid,two,recipient_address,'hash',link,one) <> 'pending' then raise exception 'Pending bypassed'; end if;
  update public.customer_emails set status='accepted', attempted_at=clock_timestamp()+interval '1 day' where id=one;
  if public.claim_customer_review_email(cid,two,recipient_address,'hash',link,null) <> 'changed' then raise exception 'Stale history allowed'; end if;
  if public.claim_customer_review_email(cid,two,recipient_address,'hash',link,one) <> 'claimed' then raise exception 'New manual request failed'; end if;
  if (select attempted_at from public.customer_emails where id=two) <=
     (select attempted_at from public.customer_emails where id=one) then raise exception 'History cursor did not advance'; end if;
end
$test$;
rollback;
