-- An older deployment may already have 20261103120000 recorded. Never replay
-- that migration, enable matching, or rewrite a previously issued receipt.
-- Only upgrade the reviewed body, leaving its ownership and grants intact.
do $upgrade$
declare
  target constant regprocedure := to_regprocedure(
    'public.apply_booking_invoice_allocation(uuid,text,uuid,timestamptz,integer,boolean,text,date,text,uuid)');
  original constant text := '66907e48849d0b134852680e81fc214277e3ebf527f8a87ba6295cb8f3fb7399';
  reviewed constant text := 'f715a5f1e1e4c65ca5e129df6bd0656ebcaa084941a0393de7dc053ba17fdef2';
  body text;
  fingerprint text;
begin
  if target is null then
    if to_regclass('public.invoice_booking_payment_allocations') is not null then
      raise exception 'Incomplete allocation installation. Review before proceeding.';
    end if;
    -- Optional module absent. Do not install it here.
    return;
  end if;
  if has_function_privilege('anon',target,'execute')
    or has_function_privilege('authenticated',target,'execute') then
    raise exception 'Review allocation access before upgrading.';
  end if;

  select replace(prosrc, E'\r\n', E'\n') into strict body from pg_catalog.pg_proc where oid=target;
  fingerprint := encode(sha256(convert_to(body, 'UTF8')), 'hex');
  if fingerprint = reviewed then return; end if;
  if fingerprint is distinct from original then
    raise exception 'Unexpected allocation definition. Compare with the reviewed migration.';
  end if;

  body := replace(body, '    insert into public.receipts(',
$receipt$    -- A manual payment ID may contain an internal booking UUID and staff text.
    -- Keep it on the private allocation. The receipt already names the invoice.
    insert into public.receipts($receipt$);
  body := replace(body, 'payment_method,payment_reference,business_snapshot,created_by_admin_id)',
                        'payment_method,business_snapshot,created_by_admin_id)');
  body := replace(body, 'p_payment_method,source.external_id,inv.business_snapshot,p_admin_id)',
                        'p_payment_method,inv.business_snapshot,p_admin_id)');

  -- Match the clean-install function byte for byte before executing any DDL.
  if encode(sha256(convert_to(body, 'UTF8')), 'hex') is distinct from reviewed then
    raise exception 'Allocation receipt upgrade did not produce the reviewed definition.';
  end if;
  execute format($ddl$
    create or replace function public.apply_booking_invoice_allocation(
      p_invoice_id uuid, p_source_payment_external_id text, p_operation_id uuid,
      p_expected_invoice_updated_at timestamptz, p_expected_journey_revision integer,
      p_deposit_reviewed boolean, p_payment_method text, p_payment_date date,
      p_review_reason text, p_admin_id uuid
    ) returns jsonb language plpgsql security definer set search_path=public,pg_temp as %L
  $ddl$, body);
end $upgrade$;
