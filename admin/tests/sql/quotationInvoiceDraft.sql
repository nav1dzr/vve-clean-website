-- Disposable local database only, after loading the relevant migrations.
-- No network, mailer, storage, Stripe or customer records are required.
begin;
do $test$
declare
  staff uuid := gen_random_uuid();
  booking uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  draft uuid;
  result jsonb;
  doc jsonb := '{"options":[{"items":[{"description":"Unused","quantity":1,"unitPence":1}]},
                            {"items":[{"description":"Example","quantity":2,"unitPence":12525}]}]}';
  header jsonb := jsonb_build_object('customer_name','TEST PREVIEW','booking_id',booking,'booking_ref_snapshot','TEST-ONLY',
    'subtotal',250.5,'total',250.5,'tax_total',0,'document_discount',0,'deposit_applied',32.5,
    'amount_due',218,'payment_option','bank_transfer');
  items jsonb := '[{"description":"Example","quantity":2,"unit_price":125.25,"line_discount":0,"line_total":250.50}]';
begin
  if inet_server_addr() is not null or current_user <> 'quotatest' then
    raise exception 'Use a disposable single-user PostgreSQL fixture only';
  end if;
  if has_function_privilege('anon','public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb)','EXECUTE')
     or has_function_privilege('authenticated','public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb)','EXECUTE') then
    raise exception 'exposed function';
  end if;
  if has_table_privilege('anon','public.crm_quotations','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','public.crm_quotations','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','public.revise_crm_quotation(uuid,integer,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.revise_crm_quotation(uuid,integer,uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb)','EXECUTE')
    or not exists(select 1 from pg_class where oid='public.crm_quotations'::regclass and relrowsecurity) then
    raise exception 'incorrect quotation permissions';
  end if;
  insert into public.admin_users(id) values(staff);
  insert into public.bookings(id,booking_ref,deposit_amount,payment_status,status) values(booking,'TEST-ONLY',32.5,'paid','confirmed');
  insert into public.booking_journeys(booking_id,state,paid_pence) values(booking,'confirmed',3250);
  insert into public.crm_quotations(id,booking_id,booking_ref,status,revision,accepted_option,document,issued_at,issued_pdf,accepted_at,created_by,updated_by)
    values(q,booking,'TEST-ONLY','accepted',4,1,doc,now(),'test',now(),staff,staff),
          (other,booking,'TEST-ONLY','accepted',4,1,doc,now(),'test',now(),staff,staff);
  begin
    perform public.quotation_invoice_draft(q,4,1,staff,null,null);
    raise exception 'guessed a payment without a ledger entry';
  exception when serialization_failure then null; end;
  insert into public.booking_journey_payments(external_id,booking_id,kind,amount_pence,currency)
    values('test-deposit',booking,'manual_deposit',3250,'gbp');
  result := public.quotation_invoice_draft(q,4,1,staff,null,null);
  if result is distinct from '{"depositPence":3250}'::jsonb then raise exception 'wrong deposit review'; end if;
  begin
    perform public.quotation_invoice_draft(q,3,1,staff,header,items);
    raise exception 'stale revision accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.quotation_invoice_draft(q,4,0,staff,header,items);
    raise exception 'wrong option accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.quotation_invoice_draft(q,4,1,staff,header || '{"deposit_applied":0,"amount_due":250.50}',items);
    raise exception 'ignored the existing deposit';
  exception when serialization_failure then null; end;
  begin
    perform public.quotation_invoice_draft(q,4,1,staff,header,jsonb_set(items,'{0,unit_price}','1'));
    raise exception 'substituted prices accepted';
  exception when serialization_failure then null; end;
  begin
    update public.booking_journeys set refunded_pence=50 where booking_id=booking;
    perform public.quotation_invoice_draft(q,4,1,staff,header,items);
    raise exception 'refund accepted';
  exception when serialization_failure then null; end;
  begin
    insert into public.booking_journey_payments(external_id,booking_id,kind,amount_pence,currency)
      values('other',booking,'balance',5000,'gbp');
    perform public.quotation_invoice_draft(q,4,1,staff,header,items);
    raise exception 'balance counted as deposit';
  exception when serialization_failure then null; end;
  if exists (select 1 from public.invoices where booking_id=booking) then raise exception 'unexpected write'; end if;
  begin
    alter table public.invoice_items add constraint test_failure check (description <> 'Example');
    perform public.quotation_invoice_draft(q,4,1,staff,header,items);
    raise exception 'failure test did not abort';
  exception when check_violation then null; end;
  if exists(select 1 from public.invoices where booking_id=booking)
     or exists(select 1 from public.crm_quotations where id=q and invoice_id is not null)
     then raise exception 'failed write left a partial invoice'; end if;
  result := public.quotation_invoice_draft(q,4,1,staff,header,items);
  draft := (result->>'invoiceId')::uuid;
  if public.quotation_invoice_draft(q,4,1,staff,header,items) is distinct from result
     or public.quotation_invoice_draft(q,4,1,staff,null,null) is distinct from result then raise exception 'non-idempotent repeat'; end if;
  begin
    perform public.quotation_invoice_draft(other,4,1,staff,header,items);
    raise exception 'duplicate booking invoice';
  exception when serialization_failure then null; end;
  if not exists(select 1 from public.invoices where id=draft and invoice_number is null and document_status='draft'
      and payment_status='unpaid' and total=250.5 and deposit_applied=32.5 and amount_due=218 and amount_paid=0)
    or (select count(*) from public.invoices where booking_id=booking)<>1
    or (select count(*) from public.invoice_items where invoice_id=draft and line_total=250.5)<>1
    or (select count(*) from public.invoice_events where document_id=draft and event_type='created')<>1
    or exists(select 1 from public.invoice_payments where invoice_id=draft) then raise exception 'incorrect draft or duplicate'; end if;
  update public.crm_quotations set booking_id=null,booking_ref=null where id=other;
  if public.quotation_invoice_draft(other,4,1,staff,null,null) is distinct from '{"depositPence":0}'::jsonb then
    raise exception 'unlinked quotation got a payment'; end if;
  update public.crm_quotations set document=jsonb_set(doc,'{options,1,items,0,discountPence}','1005') where id=other;
  header := header || '{"booking_id":null,"booking_ref_snapshot":null,"deposit_applied":0,"amount_due":250.50}';
  begin
    perform public.quotation_invoice_draft(other,4,1,staff,header,items);
    raise exception 'lost the approved line discount';
  exception when serialization_failure then null; end;
  header := header || '{"subtotal":240.45,"total":240.45,"amount_due":240.45}';
  items := jsonb_set(jsonb_set(items,'{0,line_discount}','10.05'),'{0,line_total}','240.45');
  result := public.quotation_invoice_draft(other,4,1,staff,header,items);
  draft := (result->>'invoiceId')::uuid;
  if not exists(select 1 from public.invoices where id=draft and document_status='draft' and invoice_number is null
     and amount_due=240.45 and deposit_applied=0 and tax_total=0 and total=240.45)
    or not exists(select 1 from public.invoice_items where invoice_id=draft and line_discount=10.05 and line_total=240.45)
    then raise exception 'incorrect discounted draft'; end if;
end;
$test$;

-- Both reviewing and posting must fail, even when a client skips the review.
create function pg_temp.expect_review(q uuid, staff uuid, header jsonb, items jsonb, reason text)
returns void language plpgsql as $check$
begin
  begin
    perform public.quotation_invoice_draft(q,1,0,staff,null,null);
    raise exception 'review accepted for %',reason;
  exception when serialization_failure then
    if sqlerrm <> 'quotation_booking_review' then raise; end if;
  end;
  begin
    perform public.quotation_invoice_draft(q,1,0,staff,header,items);
    raise exception 'save accepted for %',reason;
  exception when serialization_failure then
    if sqlerrm <> 'quotation_booking_review' then raise; end if;
  end;
end;
$check$;

do $legacy$
declare
  staff uuid := gen_random_uuid();
  booking uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  payer_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  draft uuid;
  result jsonb;
  changed jsonb;
  scenario record;
  doc jsonb := '{"options":[{"items":[{"description":"Example","quantity":2,"unitPence":12525}]}]}';
  header jsonb := jsonb_build_object('customer_name','TEST PREVIEW','booking_id',booking,'booking_ref_snapshot','TEST-LEGACY',
    'subtotal',250.5,'total',250.5,'tax_total',0,'document_discount',0,'deposit_applied',0,
    'amount_due',250.5,'payment_option','bank_transfer');
  items jsonb := '[{"description":"Example","quantity":2,"unit_price":125.25,"line_discount":0,"line_total":250.50}]';
begin
  insert into public.admin_users(id) values(staff);
  insert into public.bookings(id,booking_ref,deposit_amount,payment_status,status,balance_status)
    values(booking,'TEST-LEGACY',0,'pending_payment','confirmed','not_due');
  insert into public.crm_quotations(id,booking_id,booking_ref,status,accepted_option,document,issued_at,issued_pdf,accepted_at,created_by,updated_by)
    values(q,booking,'TEST-LEGACY','accepted',0,doc,now(),'test',now(),staff,staff);
  if public.quotation_invoice_draft(q,1,0,staff,null,null) is distinct from '{"depositPence":0}'::jsonb then
    raise exception 'blocked genuine unpaid legacy booking';
  end if;
  for scenario in select * from (values
    ('completed','paid'),('completed','waived'),('cancelled','not_due'),('no_show',null)
  ) as cases(job,balance) loop
    update public.bookings set status=scenario.job, balance_status=scenario.balance where id=booking;
    perform pg_temp.expect_review(q,staff,header,items,concat(scenario.job,' / ',scenario.balance));
  end loop;
  update public.bookings set status='confirmed',balance_status='outstanding',balance_paid_at=now() where id=booking;
  perform pg_temp.expect_review(q,staff,header,items,'unexpected legacy paid timestamp');
  update public.bookings set balance_paid_at=null,balance_payment_method='cash' where id=booking;
  perform pg_temp.expect_review(q,staff,header,items,'unexpected legacy payment method');
  update public.bookings set balance_payment_method=null,payment_status='paid' where id=booking;
  perform pg_temp.expect_review(q,staff,header,items,'paid with zero deposit');
  update public.bookings set payment_status='pending_payment',balance_status='not_due' where id=booking;
  begin
    insert into public.receipts(booking_id,customer_name,total_paid) values(booking,'TEST RECEIPT',250.50);
    perform pg_temp.expect_review(q,staff,header,items,'receipt despite pending payment');
    raise exception 'roll back receipt fixture' using errcode='ZX001';
  exception when sqlstate 'ZX001' then null; end;
  begin
    insert into public.booking_journeys(booking_id,state,snapshot) values(booking,'confirmed','{"paymentPlan":"after_clean"}');
    if public.quotation_invoice_draft(q,1,0,staff,null,null) is distinct from '{"depositPence":0}'::jsonb then
      raise exception 'blocked genuine pay-after booking';
    end if;
    update public.bookings set balance_status='waived' where id=booking;
    perform pg_temp.expect_review(q,staff,header,items,'waived with confirmed journey');
    update public.bookings set status='cancelled',balance_status=null where id=booking;
    perform pg_temp.expect_review(q,staff,header,items,'cancelled with confirmed journey');
    update public.bookings set status='confirmed' where id=booking;
    for scenario in select unnest(array['cancelled','payment_review','expired','change_pending','offered','completed']) as state loop
      update public.booking_journeys set state=scenario.state where booking_id=booking;
      perform pg_temp.expect_review(q,staff,header,items,'conflicting journey ' || scenario.state);
    end loop;
    update public.booking_journeys set state='confirmed',checkout_id='TEST-OPEN' where booking_id=booking;
    perform pg_temp.expect_review(q,staff,header,items,'payment in progress');
    update public.booking_journeys set checkout_id=null,snapshot='{"paymentPlan":"deposit_after_agreement"}' where booking_id=booking;
    perform pg_temp.expect_review(q,staff,header,items,'expected deposit missing');
    raise exception 'roll back journey fixture' using errcode='ZX001';
  exception when sqlstate 'ZX001' then null; end;

  insert into public.customers(id,name,email) values
    (owner_id,'Test service','shared@example.invalid'),(payer_id,'Test payer','shared@example.invalid'),
    (other_id,'Other','shared@example.invalid');
  update public.bookings set first_source='admin_manual',request_key=gen_random_uuid(),email='shared@example.invalid',
    quote_config=jsonb_build_object('manualCustomerId',owner_id,'bookingContactRoles',jsonb_build_object('payer',payer_id))
    where id=booking;
  if public.quotation_invoice_draft(q,1,0,staff,null,null) is distinct from '{"depositPence":0}'::jsonb then
    raise exception 'trusted a public request';
  end if;
  begin
    perform public.quotation_invoice_draft(q,1,0,staff,header || jsonb_build_object('billing_customer_id',owner_id),items);
    raise exception 'attached a customer from a public request';
  exception when serialization_failure then
    if sqlerrm <> 'quotation_customer_review' then raise; end if;
  end;
  update public.bookings set request_key=null where id=booking;
  result := public.quotation_invoice_draft(q,1,0,staff,null,null);
  if result->'bookingCustomers' is distinct from jsonb_build_array(
      jsonb_build_object('id',owner_id,'name','Test service','role','owner'),
      jsonb_build_object('id',payer_id,'name','Test payer','role','payer')) then
    raise exception 'incorrect record choices';
  end if;
  header := header || jsonb_build_object('reviewed_owner_id',owner_id,'billing_customer_id',payer_id,'service_customer_id',owner_id);
  for changed in select unnest(array[
    header - 'reviewed_owner_id', header || jsonb_build_object('reviewed_owner_id',other_id),
    header - 'billing_customer_id', header - 'service_customer_id',
    header || '{"billing_customer_id":null,"service_customer_id":null}'::jsonb,
    header || jsonb_build_object('billing_customer_id',other_id), header || jsonb_build_object('service_customer_id',other_id)
  ]) loop
    begin
      perform public.quotation_invoice_draft(q,1,0,staff,changed,items);
      raise exception 'unconfirmed or unrelated customer accepted';
    exception when serialization_failure then
      if sqlerrm <> 'quotation_customer_review' then raise; end if;
    end;
  end loop;
  begin
    update public.bookings set quote_config=quote_config - 'bookingContactRoles' where id=booking;
    perform public.quotation_invoice_draft(q,1,0,staff,header,items);
    raise exception 'accepted a former payer after the booking changed';
  exception when serialization_failure then
    if sqlerrm <> 'quotation_customer_review' then raise; end if;
  end;
  begin
    changed := header || '{"billing_customer_id":null}'::jsonb;
    draft := (public.quotation_invoice_draft(q,1,0,staff,changed,items)->>'invoiceId')::uuid;
    if not exists(select 1 from public.invoices where id=draft and service_customer_id=owner_id and billing_customer_id is null)
      then raise exception 'attached an unselected payer'; end if;
    raise exception 'roll back service-only fixture' using errcode='ZX001';
  exception when sqlstate 'ZX001' then null; end;
  if exists(select 1 from public.invoices where booking_id=booking) then raise exception 'unexpected draft'; end if;
  result := public.quotation_invoice_draft(q,1,0,staff,header,items);
  draft := (result->>'invoiceId')::uuid;
  if not exists(select 1 from public.invoices where id=draft and booking_id=booking and billing_customer_id=payer_id
    and service_customer_id=owner_id and document_status='draft' and amount_due=250.50 and deposit_applied=0)
    then raise exception 'wrong unpaid draft or missing confirmed links'; end if;
  perform public.invoice_financial_mutation('issue',draft,
    jsonb_build_object('expected_updated_at',(select updated_at from public.invoices where id=draft)),staff);
  perform public.invoice_financial_mutation('record_payment',draft,
    jsonb_build_object('operation_id',gen_random_uuid(),'amount',250.50,'method','cash','payment_date',current_date),staff);
  insert into public.receipts(invoice_id,booking_id,customer_name,total_paid)
    select id,booking_id,customer_name,amount_paid from public.invoices where id=draft and payment_status='paid';
  update public.bookings set status='completed',balance_status='paid' where id=booking;
  if public.quotation_invoice_draft(q,1,0,staff,header,items) is distinct from result
    or public.quotation_invoice_draft(q,1,0,staff,null,null) is distinct from result
    or (select count(*) from public.invoices where booking_id=booking) <> 1
    or not exists(select 1 from public.invoices i join public.receipts r on r.invoice_id=i.id
      where i.id=draft and i.document_status='issued' and i.amount_due=0 and r.total_paid=250.50
      and i.service_customer_id=owner_id and i.billing_customer_id=payer_id)
    then raise exception 'invoice retry or customer links after payment failed'; end if;
end;
$legacy$;
rollback;
