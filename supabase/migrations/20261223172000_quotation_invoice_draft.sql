-- Independent, optional quotation feature. No payment writes, invoice numbering,
-- issuance, backfill, or trigger on general invoice creation.
begin;

alter table public.crm_quotations
  add column invoice_id uuid unique references public.invoices(id);

-- GET passes two SQL NULLs and only reviews eligibility. POST reruns the same
-- checks under the same locks and commits the complete draft or nothing.
create function public.quotation_invoice_draft(
  p_id uuid, p_revision integer, p_option integer, p_actor uuid,
  p_invoice jsonb, p_items jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  q public.crm_quotations;
  j public.booking_journeys;
  b public.bookings;
  h public.invoices;
  chosen jsonb;
  deposit bigint := 0;
  gross numeric;
  result_id uuid;
begin
  if not exists(select 1 from public.admin_users where id = p_actor) then
    raise exception 'quotation_admin_required' using errcode='42501';
  end if;
  select * into q from public.crm_quotations where id = p_id for update;
  if not found or q.status <> 'accepted' or q.revision is distinct from p_revision
      or q.accepted_option is distinct from p_option or p_option is null or p_option < 0 then
    raise exception 'quotation_stale' using errcode='40001';
  end if;
  -- A repeat after a lost response always reopens the same document, even
  -- if it has since been issued, voided, or the booking has changed.
  if q.invoice_id is not null then
    return jsonb_build_object('invoiceId', q.invoice_id);
  end if;
  chosen := q.document->'options'->p_option->'items';
  if jsonb_typeof(chosen) is distinct from 'array' or jsonb_array_length(chosen) not between 1 and 100
      or exists(select 1 from jsonb_array_elements(chosen) x where x->>'unitPence' is null) then
    raise exception 'quotation_stale' using errcode='40001';
  end if;

  if q.booking_id is not null then
    -- Match booking payment lock order. The historic booking deposit column
    -- is NOT evidence of payment by itself. Only a single verified ledger
    -- deposit can be applied, never a balance, refund, or guessed amount.
    select * into j from public.booking_journeys where booking_id = q.booking_id for update;
    select * into b from public.bookings where id = q.booking_id for update;
    if not found or b.booking_ref is distinct from q.booking_ref
      or exists(select 1 from public.invoices i
         where (i.booking_id = b.id or (q.booking_ref is not null and i.booking_ref_snapshot = q.booking_ref))
         and i.document_status in ('draft', 'issued'))
      or j.state in ('cancelled','payment_review') or j.refunded_pence <> 0 then
      raise exception 'quotation_booking_review' using errcode='40001';
    end if;
    select case when count(*) = 0 then 0
                when count(*) = 1 and bool_and(kind in ('deposit','manual_deposit') and
                  currency = 'gbp' and amount_pence > 0 and btrim(external_id) <> '') then sum(amount_pence)
                else -1 end into deposit
      from public.booking_journey_payments where booking_id = q.booking_id;
    if deposit < 0 or deposit <> coalesce(j.paid_pence,0) or deposit is distinct from b.deposit_amount * 100
      or (deposit = 0 and b.payment_status <> 'pending_payment')
      or (deposit > 0 and (b.payment_status <> 'paid' or j.state not in ('confirmed','completed'))) then
      raise exception 'quotation_booking_review' using errcode='40001';
    end if;
  elsif q.booking_ref is not null then
    raise exception 'quotation_booking_review' using errcode='40001';
  end if;

  if p_invoice is null and p_items is null then
    return jsonb_build_object('depositPence', deposit);
  end if;
  h := jsonb_populate_record(null::public.invoices, p_invoice);
  if h.booking_id is distinct from q.booking_id or h.booking_ref_snapshot is distinct from q.booking_ref
      or h.deposit_applied * 100 is distinct from deposit or h.document_discount is distinct from 0
      or h.tax_total is distinct from 0 or jsonb_typeof(p_items) is distinct from 'array'
      or jsonb_array_length(chosen) <> jsonb_array_length(p_items) then
    raise exception 'quotation_stale' using errcode='40001';
  end if;
  if exists(
    select 1 from jsonb_array_elements(p_items) with ordinality as line(item,n)
    cross join lateral (select chosen->(n::integer - 1) as original) src
    where item->>'description' is distinct from original->>'description'
       or item->'quantity' is distinct from original->'quantity'
       or (item->>'unit_price')::numeric * 100 is distinct from (original->>'unitPence')::numeric
       or (item->>'line_discount')::numeric * 100 is distinct from coalesce((original->>'discountPence')::numeric, 0)
       or (item->>'line_total')::numeric * 100 is distinct from
          round((original->>'unitPence')::numeric * (original->>'quantity')::numeric) - coalesce((original->>'discountPence')::numeric, 0)
  ) then raise exception 'quotation_stale' using errcode='40001'; end if;
  select sum((x->>'line_total')::numeric) into gross from jsonb_array_elements(p_items) x;
  if h.total is distinct from gross or h.subtotal is distinct from gross
     or h.amount_due is distinct from gross - h.deposit_applied or h.amount_due <= 0 then
    raise exception 'quotation_stale' using errcode='40001';
  end if;

  insert into public.invoices (
    booking_id,booking_ref_snapshot,customer_name,customer_email,customer_phone,customer_address,
    customer_postcode,po_reference,issue_date,due_date,service_date,subtotal,total,deposit_applied,
    amount_due,customer_notes,internal_notes,payment_terms,created_by_admin_id,payment_option,
    stripe_payment_link_url,service_contact_name,service_contact_email,service_contact_phone,
    service_address,service_contact_postcode,invoice_recipient_email,receipt_recipient_email,
    billing_customer_id,service_customer_id
  ) values (
    q.booking_id,q.booking_ref,h.customer_name,h.customer_email,h.customer_phone,h.customer_address,
    h.customer_postcode,h.po_reference,h.issue_date,h.due_date,h.service_date,gross,gross,h.deposit_applied,
    h.amount_due,h.customer_notes,h.internal_notes,h.payment_terms,p_actor,h.payment_option,
    h.stripe_payment_link_url,h.service_contact_name,h.service_contact_email,h.service_contact_phone,
    h.service_address,h.service_contact_postcode,h.invoice_recipient_email,h.receipt_recipient_email,
    h.billing_customer_id,h.service_customer_id
  ) returning id into result_id;
  insert into public.invoice_items(invoice_id,description,quantity,unit_price,line_discount,line_total,sort_order)
    select result_id,item->>'description',(item->>'quantity')::numeric,(item->>'unit_price')::numeric,
      (item->>'line_discount')::numeric,(item->>'line_total')::numeric,n-1
    from jsonb_array_elements(p_items) with ordinality as line(item,n);
  insert into public.invoice_events(document_type,document_id,event_type,admin_id,metadata)
    values ('invoice',result_id,'created',p_actor,
       jsonb_build_object('quotationId',q.id,'quotationRevision',p_revision,'acceptedOption',p_option));
  update public.crm_quotations set invoice_id=result_id where id=q.id;
  return jsonb_build_object('invoiceId',result_id);
end;
$$;
revoke all on function public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.quotation_invoice_draft(uuid,integer,integer,uuid,jsonb,jsonb) to service_role;
commit;
