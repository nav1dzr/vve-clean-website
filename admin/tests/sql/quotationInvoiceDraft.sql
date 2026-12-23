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
  insert into public.bookings(id,booking_ref,deposit_amount,payment_status) values(booking,'TEST-ONLY',32.5,'paid');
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
rollback;
