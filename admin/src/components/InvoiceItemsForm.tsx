import { useState, useEffect, useRef, type FormEvent } from 'react';
import type {
  InvoiceCustomer, InvoiceDraftInput, InvoiceDraftItemInput, InvoiceServiceContact, PaymentOptionValue,
} from '../types/invoice';
import { PAYMENT_OPTION_VALUES } from '../types/invoice';
import { formatMoney } from '../lib/format';
import { quotationOptionPence } from '../../shared/quotationMoney.js';
import { buildBookingRefBase } from '../lib/bookingRef';
import ServiceTemplateCombobox from './ServiceTemplateCombobox';
import CatalogueItemCombobox from './CatalogueItemCombobox';
import type { CatalogueItem } from '../types/catalogue';
import StructuredAddressFields from './StructuredAddressFields';
import CleaningRecordBuilder from './CleaningRecordBuilder';
import {
  readInvoiceDraftRecovery, writeInvoiceDraftRecovery, clearInvoiceDraftRecovery,
  INVOICE_RECOVERY_CLEARED_EVENT, type InvoiceRecoveryContext, type InvoiceRecoverySnapshot,
} from '../lib/invoiceDraftRecovery';

const PAYMENT_OPTION_LABELS: Record<PaymentOptionValue, string> = {
  bank_transfer: 'Bank transfer',
  stripe_payment_link: 'Stripe payment link',
  both: 'Both (bank transfer and card)',
};

const MAX_ITEMS = 100;

// Allows: empty, positive integers, decimals up to 2 places.
// Rejects: negatives, letters, multiple decimal points, 3+ decimal places.
const NUMERIC_RE = /^$|^\d+\.?\d{0,2}$/;

type RawItemNumerics = Partial<Record<'qty' | 'price' | 'discount', string>>;

interface FormItem extends InvoiceDraftItemInput {
  key: string;
}

function newKey() {
  return 'item-' + crypto.randomUUID();
}

function emptyItem(): FormItem {
  return { key: newKey(), description: '', quantity: 1, unitPrice: 0, lineDiscount: 0 };
}

const emptyServiceContact: InvoiceServiceContact = { name: '', email: '', phone: '', address: '', postcode: '' };

export interface BookingCustomer {
  id: string;
  name: string;
  role: 'owner' | 'payer' | 'tenant' | 'agent';
}

function customerOptions(customers: BookingCustomer[]) {
  const records = new Map<string, { name: string; roles: string[] }>();
  for (const { id, name, role } of customers) {
    const record = records.get(id) ?? { name, roles: [] };
    record.roles.push(role === 'owner' ? 'booking customer' : role);
    records.set(id, record);
  }
  return Array.from(records, ([id, { name, roles }]) => (
    <option key={id} value={id}>{name} ({roles.join(', ')})</option>
  ));
}

export interface InvoiceItemsFormValue {
  customer: InvoiceCustomer;
  items: FormItem[];
  poReference: string;
  issueDate: string;
  dueDate: string;
  serviceDate: string;
  documentDiscount: number;
  depositApplied: number;
  customerNotes: string;
  internalNotes: string;
  paymentTerms: string;
  paymentOption: PaymentOptionValue;
  stripePaymentLinkUrl: string;
  serviceContact: InvoiceServiceContact;
  invoiceRecipientEmail: string;
  receiptRecipientEmail: string;
  billingCustomerId: string | null;
  serviceCustomerId: string | null;
}

export function emptyFormValue(prefill?: Partial<InvoiceItemsFormValue>): InvoiceItemsFormValue {
  return {
    customer: { name: '', email: '', phone: '', address: '', postcode: '' },
    items: [emptyItem()],
    poReference: '',
    issueDate: '',
    dueDate: '',
    serviceDate: '',
    documentDiscount: 0,
    depositApplied: 0,
    customerNotes: '',
    internalNotes: '',
    paymentTerms: 'Payment is due on the cleaning day.',
    paymentOption: 'bank_transfer',
    stripePaymentLinkUrl: '',
    serviceContact: emptyServiceContact,
    invoiceRecipientEmail: '',
    receiptRecipientEmail: '',
    billingCustomerId: null,
    serviceCustomerId: null,
    ...prefill,
  };
}

// Preview-only client-side totals — never authoritative (the server always
// recalculates from raw input on every write, per
// INVOICE_RECEIPT_IMPLEMENTATION_PLAN.md §10). Deliberately simple: no
// pence-rounding rigor needed for a live "roughly what will this cost"
// summary, unlike admin/api/_lib/invoiceCalculations.js.
function previewTotals(value: InvoiceItemsFormValue, acceptedQuotation: boolean) {
  // Accepted lines must match the issued quotation, including rounding per line.
  const subtotal = acceptedQuotation
    ? (quotationOptionPence({ items: value.items.map(i => ({
      quantity: i.quantity, unitPence: Math.round(i.unitPrice * 100), discountPence: Math.round(i.lineDiscount * 100),
    })) }) ?? 0) / 100
    : value.items.reduce((sum, i) => sum + i.quantity * i.unitPrice - i.lineDiscount, 0);
  const total = Math.max(0, subtotal - value.documentDiscount);
  const amountDue = Math.max(0, total - value.depositApplied);
  return { subtotal, total, amountDue };
}

interface Props {
  initial: InvoiceItemsFormValue;
  onSubmit: (input: InvoiceDraftInput) => Promise<void | boolean>;
  submitLabel: string;
  submitting: boolean;
  error: string | null;
  recovery?: InvoiceRecoveryContext;
  acceptedQuotation?: boolean;
  bookingCustomers?: BookingCustomer[];
  onDirtyChange?: (dirty: boolean) => void;
  submissionBlocked?: boolean;
  secondaryAction?: { label: string; onClick: () => void; disabled?: boolean };
}

function hasAnyServiceContactField(sc: InvoiceServiceContact): boolean {
  return Boolean(sc.name?.trim() || sc.email?.trim() || sc.phone?.trim() || sc.address?.trim() || sc.postcode?.trim());
}

function recoveryText(snapshot: InvoiceRecoverySnapshot): string {
  const v = snapshot.value;
  const contact = (label: string, c: InvoiceCustomer | InvoiceServiceContact) => [
    label, 'Name: ' + (c.name || ''), 'Email: ' + (c.email || ''), 'Phone: ' + (c.phone || ''),
    'Address: ' + (c.address || ''), 'Postcode: ' + (c.postcode || ''),
  ];
  const amount = (key: string, field: 'qty' | 'price' | 'discount', fallback: number) => {
    const raw = snapshot.rawNumerics[key]?.[field];
    return raw === '' ? '[empty field]' : raw ?? String(fallback);
  };
  return [
    'EARLIER UNSAVED INVOICE COPY — not the current saved invoice', '',
    ...contact('BILLING CONTACT', v.customer), '',
    'Booking reference: ' + v.poReference, 'Issue date: ' + v.issueDate,
    'Due date: ' + v.dueDate, 'Service date: ' + v.serviceDate, '',
    'LINE ITEMS', ...v.items.flatMap((item, index) => [
      String(index + 1) + '. ' + item.description,
      'Quantity: ' + amount(item.key, 'qty', item.quantity),
      'Unit price (£): ' + amount(item.key, 'price', item.unitPrice),
      'Line discount (£): ' + amount(item.key, 'discount', item.lineDiscount), '',
    ]),
    'Document discount (£): ' + v.documentDiscount, 'Deposit received (£): ' + v.depositApplied,
    'Payment terms: ' + v.paymentTerms, 'Payment option: ' + PAYMENT_OPTION_LABELS[v.paymentOption],
    'Stripe link: ' + v.stripePaymentLinkUrl, '',
    'Separate service contact selected: ' + (snapshot.serviceContactEnabled ? 'Yes' : 'No'),
    ...contact('SERVICE CONTACT', v.serviceContact), '',
    'Invoice recipient: ' + v.invoiceRecipientEmail, 'Receipt recipient: ' + v.receiptRecipientEmail, '',
    'CUSTOMER NOTES', v.customerNotes, '', 'INTERNAL NOTES', v.internalNotes,
  ].join('\n');
}

export default function InvoiceItemsForm({
  initial, onSubmit, submitLabel, submitting, error, secondaryAction, recovery, onDirtyChange, submissionBlocked = false, acceptedQuotation = false, bookingCustomers,
}: Props) {
  // Parents key this form by authenticated user, document and server version.
  // Recovery is read only after the current document has loaded and passed auth.
  const [baseline] = useState<InvoiceRecoverySnapshot>(() => ({
    value: initial,
    serviceContactEnabled: hasAnyServiceContactField(initial.serviceContact),
    refManuallyEdited: Boolean(initial.poReference),
    rawNumerics: {},
  }));
  const [recoveryAtOpen] = useState(() => recovery ? readInvoiceDraftRecovery(recovery) : null);
  const restored = recoveryAtOpen?.status === 'recovered' ? recoveryAtOpen.snapshot : baseline;
  const [value, setValue] = useState<InvoiceItemsFormValue>(restored.value);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serviceContactEnabled, setServiceContactEnabled] = useState(restored.serviceContactEnabled);
  const [showRestored, setShowRestored] = useState(recoveryAtOpen?.status === 'recovered');
  const [olderCopy, setOlderCopy] = useState(recoveryAtOpen?.status === 'changed' ? recoveryAtOpen.snapshot : null);
  const [storageAvailable, setStorageAvailable] = useState(recoveryAtOpen?.status !== 'unavailable');
  const [savedFingerprint, setSavedFingerprint] = useState(() => JSON.stringify(baseline));
  const persistenceStopped = useRef(false);
  // Whether the admin has directly typed into the booking-reference field
  // (or a value was already prefilled in) — once true, postcode/service-date
  // changes never auto-populate it again. The Auto-fill button resets this,
  // so "regenerate" resumes automatic tracking rather than being a one-shot.
  const [refManuallyEdited, setRefManuallyEdited] = useState(restored.refManuallyEdited);

  // Raw string state for each item's numeric inputs while the user is actively
  // editing. Undefined means "display the committed number from FormItem".
  // Avoids the controlled-input problem where Number('') = 0 re-inserts zero
  // immediately after the user clears the field with Backspace or Delete.
  // Qty and Discount have the identical bug, so the same fix covers all three.
  const [rawNumerics, setRawNumerics] = useState<Record<string, RawItemNumerics>>(restored.rawNumerics);

  // Template state: tracks the last description text applied via the combobox
  // per item key so we can detect when the admin has typed custom text since.
  // If the description still matches the last applied template, a new template
  // selection replaces it silently; otherwise we surface a confirmation.
  const [lastAppliedTemplate, setLastAppliedTemplate] = useState<Record<string, string>>({});
  // Holds a pending template selection for an item when confirmation is needed
  // (non-empty description that differs from the last applied template).
  const [pendingTemplate, setPendingTemplate] = useState<Record<string, string>>({});

  const snapshot: InvoiceRecoverySnapshot = { value, serviceContactEnabled, refManuallyEdited, rawNumerics };
  const fingerprint = JSON.stringify(snapshot);
  const dirty = fingerprint !== savedFingerprint;
  const latestRecovery = useRef({ recovery, snapshot, dirty, blocked: Boolean(olderCopy) });
  latestRecovery.current = { recovery, snapshot, dirty, blocked: Boolean(olderCopy) };

  useEffect(() => { onDirtyChange?.(dirty || Boolean(olderCopy)); }, [dirty, olderCopy, onDirtyChange]);

  useEffect(() => {
    const latest = latestRecovery.current;
    if (!latest.recovery || persistenceStopped.current || latest.blocked) return;
    if (latest.dirty) {
      setStorageAvailable(writeInvoiceDraftRecovery(latest.recovery, latest.snapshot));
    } else {
      clearInvoiceDraftRecovery(latest.recovery);
    }
  }, [fingerprint, dirty, olderCopy, recovery?.userId, recovery?.documentKey, recovery?.baseVersion]);

  useEffect(() => {
    const persist = () => {
      const latest = latestRecovery.current;
      if (!persistenceStopped.current && !latest.blocked && latest.recovery && latest.dirty) {
        setStorageAvailable(writeInvoiceDraftRecovery(latest.recovery, latest.snapshot));
      }
    };
    const hide = () => { if (document.visibilityState === 'hidden') persist(); };
    const stop = () => { persistenceStopped.current = true; };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener(INVOICE_RECOVERY_CLEARED_EVENT, stop);
    return () => {
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener(INVOICE_RECOVERY_CLEARED_EVENT, stop);
    };
  }, []);

  function discardOlderCopy() {
    if (!window.confirm('Discard the earlier unsaved invoice copy? Copy any details you need first. The current saved invoice will stay unchanged.')) return;
    if (recovery) clearInvoiceDraftRecovery(recovery);
    setOlderCopy(null);
  }

  function discardChanges() {
    if (!window.confirm('Discard the unsaved changes in this invoice form?')) return;
    if (recovery) clearInvoiceDraftRecovery(recovery);
    setValue(baseline.value);
    setServiceContactEnabled(baseline.serviceContactEnabled);
    setRefManuallyEdited(baseline.refManuallyEdited);
    setRawNumerics({});
    setLastAppliedTemplate({});
    setPendingTemplate({});
    setValidationError(null);
    setShowRestored(false);
    setSavedFingerprint(JSON.stringify(baseline));
  }

  function handleTemplateSelect(itemKey: string, template: string) {
    const item = value.items.find((i) => i.key === itemKey);
    const currentDesc = item?.description ?? '';
    if (!currentDesc || currentDesc === (lastAppliedTemplate[itemKey] ?? '')) {
      updateItem(itemKey, { description: template });
      setLastAppliedTemplate((m) => ({ ...m, [itemKey]: template }));
    } else {
      setPendingTemplate((m) => ({ ...m, [itemKey]: template }));
    }
  }

  function confirmTemplateReplace(itemKey: string) {
    const template = pendingTemplate[itemKey];
    if (template) {
      updateItem(itemKey, { description: template });
      setLastAppliedTemplate((m) => ({ ...m, [itemKey]: template }));
      setPendingTemplate((m) => { const n = { ...m }; delete n[itemKey]; return n; });
    }
  }

  function cancelPendingTemplate(itemKey: string) {
    setPendingTemplate((m) => { const n = { ...m }; delete n[itemKey]; return n; });
  }

  // Returns spread-ready props for a numeric text input with live validation.
  function numericField(
    itemKey: string,
    field: 'qty' | 'price' | 'discount',
    numericValue: number,
    applyPatch: (v: number) => void,
  ): React.InputHTMLAttributes<HTMLInputElement> {
    const raw = rawNumerics[itemKey]?.[field];
    return {
      type: 'text',
      inputMode: 'decimal',
      value: raw !== undefined ? raw : String(numericValue),
      onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select(),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        if (!NUMERIC_RE.test(v)) return;
        setRawNumerics((m) => ({ ...m, [itemKey]: { ...m[itemKey], [field]: v } }));
        const n = parseFloat(v);
        if (Number.isFinite(n)) applyPatch(n);
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setRawNumerics((m) => {
          const entry = m[itemKey];
          if (!entry) return m;
          const next = { ...entry };
          delete next[field];
          if (Object.keys(next).length === 0) {
            const result = { ...m };
            delete result[itemKey];
            return result;
          }
          return { ...m, [itemKey]: next };
        });
        const n = parseFloat(v);
        applyPatch(Number.isFinite(n) ? n : 0);
      },
    };
  }

  const totals = previewTotals(value, acceptedQuotation);
  // Null is unanswered. The empty string is an explicit "No saved record".
  const needsCustomerReview = bookingCustomers && (
    [value.billingCustomerId, value.serviceCustomerId].some(id => id !== '' && !bookingCustomers.some(c => c.id === id))
    || (!value.billingCustomerId && !value.serviceCustomerId)
  );
  const referencePostcode = serviceContactEnabled && value.serviceContact.postcode?.trim()
    ? value.serviceContact.postcode : value.customer.postcode;

  // Prefills the booking reference once postcode + service date are both
  // available, in the same POSTCODE+DDMMYY style as buildManualBookingRef
  // (admin/api/_lib/customerLifecycle.js) — never overwrites a value the
  // admin has manually typed. Purely a convenience default on a free-text
  // field; does not touch invoice-number generation (the atomic
  // next_document_number() RPC, unrelated and untouched).
  useEffect(() => {
    if (refManuallyEdited) return;
    if (!referencePostcode || !value.serviceDate) return;
    const suggested = buildBookingRefBase(referencePostcode, value.serviceDate);
    if (suggested) setValue((v) => ({ ...v, poReference: suggested }));
  }, [referencePostcode, value.serviceDate, refManuallyEdited]);

  function updateItem(key: string, patch: Partial<FormItem>) {
    setValue((v) => ({ ...v, items: v.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));
  }

  function addItem() {
    if (value.items.length >= MAX_ITEMS) return;
    setValue((v) => ({ ...v, items: [...v.items, emptyItem()] }));
  }

  // Appends a catalogue item as a NEW, plain invoice line. The line stores
  // only copied text/numbers — deliberately no catalogue id — so editing
  // the line can never mutate the saved catalogue item, and later edits to
  // the catalogue item can never alter this (or any already-created)
  // invoice. unitPrice is exact integer-pence → pounds conversion.
  function addCatalogueItem(item: CatalogueItem) {
    if (value.items.length >= MAX_ITEMS) return;
    const description = item.description ? `${item.name} — ${item.description}` : item.name;
    setValue((v) => ({
      ...v,
      items: [
        ...v.items,
        { key: newKey(), description, quantity: 1, unitPrice: item.defaultPricePence / 100, lineDiscount: 0 },
      ],
    }));
  }

  function removeItem(key: string) {
    if (value.items.length <= 1) return;
    setValue((v) => ({ ...v, items: v.items.filter((i) => i.key !== key) }));
    setRawNumerics((current) => { const next = { ...current }; delete next[key]; return next; });
    setLastAppliedTemplate((current) => { const next = { ...current }; delete next[key]; return next; });
    setPendingTemplate((current) => { const next = { ...current }; delete next[key]; return next; });
  }

  function moveItem(key: string, direction: -1 | 1) {
    setValue((v) => {
      const index = v.items.findIndex((i) => i.key === key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= v.items.length) return v;
      const items = [...v.items];
      [items[index], items[target]] = [items[target], items[index]];
      return { ...v, items };
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setValidationError(null);
    if (submitting || submissionBlocked || olderCopy || needsCustomerReview) return;

    if (!value.customer.name.trim()) {
      setValidationError('Customer name is required.');
      return;
    }
    if (!value.customer.email?.trim() && !value.customer.phone?.trim()) {
      setValidationError('Enter at least a customer email or phone number.');
      return;
    }
    if (value.items.length === 0 || value.items.some((i) => !i.description.trim())) {
      setValidationError('Every line item needs a description.');
      return;
    }
    if (value.items.some((i) => !(i.quantity > 0))) {
      setValidationError('Every line item needs a quantity greater than zero.');
      return;
    }
    if (totals.total > 0 && value.depositApplied >= totals.total) {
      setValidationError('The booking deposit must be less than the invoice total. If the customer paid in full, issue the invoice and record the payment, or create a receipt instead.');
      return;
    }
    const requiresStripeLink = value.paymentOption === 'stripe_payment_link' || value.paymentOption === 'both';
    if (requiresStripeLink && !value.stripePaymentLinkUrl.trim()) {
      setValidationError('Enter a Stripe payment-link URL, or choose a different payment option.');
      return;
    }

    const serviceContact = serviceContactEnabled
      ? {
        name: value.serviceContact.name?.trim() || null,
        email: value.serviceContact.email?.trim() || null,
        phone: value.serviceContact.phone?.trim() || null,
        address: value.serviceContact.address?.trim() || null,
        postcode: value.serviceContact.postcode?.trim() || null,
      }
      : null;

    const input: InvoiceDraftInput = {
      customer: {
        name: value.customer.name.trim(),
        email: value.customer.email?.trim() || null,
        phone: value.customer.phone?.trim() || null,
        address: value.customer.address?.trim() || null,
        postcode: value.customer.postcode?.trim() || null,
      },
      items: value.items.map(({ description, quantity, unitPrice, lineDiscount }) => ({
        description: description.trim(), quantity, unitPrice, lineDiscount,
      })),
      poReference: value.poReference.trim() || null,
      issueDate: value.issueDate || null,
      dueDate: value.dueDate || null,
      serviceDate: value.serviceDate || null,
      documentDiscount: value.documentDiscount || 0,
      depositApplied: value.depositApplied || 0,
      customerNotes: value.customerNotes.trim() || null,
      internalNotes: value.internalNotes.trim() || null,
      paymentTerms: value.paymentTerms.trim() || null,
      paymentOption: value.paymentOption,
      stripePaymentLinkUrl: requiresStripeLink ? value.stripePaymentLinkUrl.trim() : null,
      serviceContact,
      invoiceRecipientEmail: value.invoiceRecipientEmail.trim() || null,
      receiptRecipientEmail: value.receiptRecipientEmail.trim() || null,
      // History links are independent of the optional printed service address.
      billingCustomerId: value.billingCustomerId || null,
      serviceCustomerId: value.serviceCustomerId || null,
    };

    try {
      const saved = await onSubmit(input);
      if (saved === false) return;
      persistenceStopped.current = true;
      if (recovery) clearInvoiceDraftRecovery(recovery);
      setShowRestored(false);
      setSavedFingerprint(fingerprint);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Could not save this invoice. Your unsaved changes are still here.');
    }
  }

  const inputClass = 'min-h-11 w-full rounded-lg border border-silver-300 bg-white px-3 text-base text-navy-950 outline-none focus:border-sky-500';
  const labelClass = 'mb-1 block text-sm font-medium text-navy-900';

  return (
    <form onSubmit={handleSubmit}>
      {recovery && (
        <div className="mb-4 rounded-xl border border-silver-300 bg-silver-50 p-3 text-sm text-navy-800">
          {showRestored && <p role="status" className="mb-1 font-medium">Recovered your unsaved changes from this tab.</p>}
          {olderCopy && (
            <div className="mb-3">
              <p className="font-medium">The saved invoice changed since your local edits. Your earlier unsaved copy is preserved here.</p>
              <p className="mt-1">Review and copy any details you need. Discard that older copy before editing or issuing the saved invoice shown below.</p>
              <details className="mt-2">
                <summary className="min-h-11 cursor-pointer py-3 font-medium">View earlier unsaved invoice details</summary>
                <textarea readOnly aria-label="Earlier unsaved invoice details" value={recoveryText(olderCopy)} rows={14} className="w-full rounded-lg border border-silver-300 bg-white p-3 text-base" />
              </details>
              <button type="button" onClick={discardOlderCopy} disabled={submitting} className="mt-2 min-h-11 rounded-lg border border-silver-300 bg-white px-3 font-medium">
                Discard older copy and edit saved invoice
              </button>
            </div>
          )}
          {(recoveryAtOpen?.status === 'expired' || recoveryAtOpen?.status === 'invalid') && (
            <p className="mb-1">The previous recovery copy expired or could not be read. Check the form before continuing.</p>
          )}
          <p>
            {!storageAvailable
              ? 'This browser cannot keep a recovery copy. Save your draft before leaving this page.'
              : dirty
                ? 'Unsaved changes are kept in this tab for up to 24 hours. Save the draft to keep them in the CRM.'
                : 'Recovery is kept only in this browser tab for up to 24 hours. Sign out to clear it.'}
          </p>
          {dirty && !olderCopy && (
            <button type="button" disabled={submitting} onClick={discardChanges} className="mt-2 min-h-11 rounded-lg border border-silver-300 bg-white px-3 font-medium text-navy-900">
              Discard unsaved changes
            </button>
          )}
        </div>
      )}
      <fieldset disabled={submitting || Boolean(olderCopy)} className="min-w-0">
      {bookingCustomers && (
        <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
          <h2 className="text-sm font-semibold text-navy-950">Confirm customer records</h2>
          <p className="mt-1 text-sm text-navy-700">Choose where to show this invoice and its receipt. Select the same record twice if one customer fills both roles. This does not change the contact details below.</p>
          <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            {(['billingCustomerId', 'serviceCustomerId'] as const).map(field => (
              <label key={field} className="min-w-0">
                <span className={labelClass}>{field === 'billingCustomerId' ? 'Billing customer record' : 'Service customer record'}</span>
                <select className={inputClass} required value={value[field] === '' ? 'none' : value[field] ?? ''}
                  onChange={e => setValue({ ...value, [field]: e.target.value === 'none' ? '' : e.target.value })}>
                  <option disabled value="">Choose a record</option>
                  {customerOptions(bookingCustomers)}
                  <option value="none">No saved record</option>
                </select>
              </label>
            ))}
          </div>
          {needsCustomerReview ? (
            <p className="mt-2 text-sm text-amber-900">Confirm both choices and link at least one saved record before saving.</p>
          ) : (
            <div role="status" className="mt-3 space-y-1 break-words rounded-lg bg-sky-50 p-3 text-sm text-navy-900">
              <p><strong>Billing history</strong> · {bookingCustomers.find(c => c.id === value.billingCustomerId)?.name ?? 'No saved record'}</p>
              <p><strong>Service history</strong> · {bookingCustomers.find(c => c.id === value.serviceCustomerId)?.name ?? 'No saved record'}</p>
            </div>
          )}
        </section>
      )}
      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-500">Customer</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={labelClass}>Name *</span>
            <input
              type="text"
              value={value.customer.name}
              onChange={(e) => setValue((v) => ({ ...v, customer: { ...v.customer, name: e.target.value } }))}
              className={inputClass}
            />
          </label>
          <label>
            <span className={labelClass}>Email</span>
            <input
              type="email"
              value={value.customer.email ?? ''}
              onChange={(e) => setValue((v) => ({ ...v, customer: { ...v.customer, email: e.target.value } }))}
              className={inputClass}
            />
          </label>
          <label>
            <span className={labelClass}>Phone</span>
            <input
              type="tel"
              value={value.customer.phone ?? ''}
              onChange={(e) => setValue((v) => ({ ...v, customer: { ...v.customer, phone: e.target.value } }))}
              className={inputClass}
            />
          </label>
          <StructuredAddressFields
            idPrefix="invoice-customer"
            address={value.customer.address ?? ''}
            postcode={value.customer.postcode ?? ''}
            onAddressChange={(address) => setValue((v) => ({ ...v, customer: { ...v.customer, address } }))}
            onPostcodeChange={(postcode) => setValue((v) => ({ ...v, customer: { ...v.customer, postcode } }))}
            legend="Billing address"
          />
        </div>
      </section>

      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-500">Dates & reference</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label>
            <span className={labelClass}>Issue date</span>
            <input type="date" value={value.issueDate} onChange={(e) => setValue((v) => ({ ...v, issueDate: e.target.value }))} className={inputClass} />
          </label>
          <label>
            <span className={labelClass}>Due date</span>
            <input type="date" value={value.dueDate} onChange={(e) => setValue((v) => ({ ...v, dueDate: e.target.value }))} className={inputClass} />
          </label>
          <label>
            <span className={labelClass}>Service date</span>
            <input type="date" value={value.serviceDate} onChange={(e) => setValue((v) => ({ ...v, serviceDate: e.target.value }))} className={inputClass} />
          </label>
          <label className="sm:col-span-3">
            <span className={labelClass}>Booking reference</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={value.poReference}
                onChange={(e) => {
                  setRefManuallyEdited(true);
                  setValue((v) => ({ ...v, poReference: e.target.value }));
                }}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => {
                  const suggested = buildBookingRefBase(referencePostcode, value.serviceDate);
                  if (suggested) setValue((v) => ({ ...v, poReference: suggested }));
                  setRefManuallyEdited(false);
                }}
                disabled={!referencePostcode || !value.serviceDate}
                title={!referencePostcode || !value.serviceDate ? 'Set a postcode and service date first' : 'Fill in from service postcode + service date'}
                className="shrink-0 rounded-lg border border-silver-300 px-3 text-sm font-medium text-navy-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Auto-fill
              </button>
            </div>
          </label>
        </div>
      </section>

      {acceptedQuotation ? (
        <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-navy-500">Accepted items</h2>
          <ul className="mt-2 divide-y divide-silver-200">
            {value.items.map(item => (
              <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-words text-navy-950">{item.description}</span>
                <span className="text-navy-700">{item.quantity} × {formatMoney(item.unitPrice)}{item.lineDiscount ? ' − ' + formatMoney(item.lineDiscount) : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-navy-500">Line items</h2>
          <button type="button" onClick={addItem} className="min-h-11 rounded-lg border border-silver-300 px-3 text-sm font-medium text-navy-900 hover:bg-silver-100">
            + Add item
          </button>
        </div>

        <div className="mb-3">
          <CatalogueItemCombobox onSelect={addCatalogueItem} />
        </div>

        <div className="space-y-3">
          {value.items.map((item, index) => (
            <div key={item.key} className="rounded-lg border border-silver-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-navy-500">Item {index + 1}</span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => moveItem(item.key, -1)} disabled={index === 0} className="min-h-8 min-w-8 rounded border border-silver-300 text-xs text-navy-700 disabled:opacity-30" aria-label={`Move item ${index + 1} up`}>
                    ↑
                  </button>
                  <button type="button" onClick={() => moveItem(item.key, 1)} disabled={index === value.items.length - 1} className="min-h-8 min-w-8 rounded border border-silver-300 text-xs text-navy-700 disabled:opacity-30" aria-label={`Move item ${index + 1} down`}>
                    ↓
                  </button>
                  <button type="button" onClick={() => removeItem(item.key)} disabled={value.items.length <= 1} className="min-h-8 rounded border border-silver-300 px-2 text-xs text-red-700 disabled:opacity-30">
                    Remove
                  </button>
                </div>
              </div>
              <ServiceTemplateCombobox
                itemKey={item.key}
                onSelect={(template) => handleTemplateSelect(item.key, template)}
              />
              {pendingTemplate[item.key] && (
                <div className="mb-2 rounded-lg border border-silver-300 bg-silver-50 p-2 text-sm">
                  <p className="mb-1.5 text-navy-700">
                    Replace current description with:{' '}
                    <span className="font-medium text-navy-950">{pendingTemplate[item.key]}</span>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => cancelPendingTemplate(item.key)}
                      className="rounded border border-silver-300 px-2 py-0.5 text-xs text-navy-700 hover:bg-silver-100"
                    >
                      Keep existing
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmTemplateReplace(item.key)}
                      className="rounded bg-navy-950 px-2 py-0.5 text-xs font-medium text-white hover:bg-navy-900"
                    >
                      Replace
                    </button>
                  </div>
                </div>
              )}
              <label className="mb-2 block">
                <span className={labelClass}>Description</span>
                <input
                  type="text"
                  value={item.description}
                  onChange={(e) => {
                    updateItem(item.key, { description: e.target.value });
                    if (pendingTemplate[item.key]) cancelPendingTemplate(item.key);
                  }}
                  className={inputClass}
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label>
                  <span className={labelClass}>Qty</span>
                  <input {...numericField(item.key, 'qty', item.quantity, (v) => updateItem(item.key, { quantity: v }))} className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>Unit price (£)</span>
                  <input {...numericField(item.key, 'price', item.unitPrice, (v) => updateItem(item.key, { unitPrice: v }))} className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>Discount (£)</span>
                  <input {...numericField(item.key, 'discount', item.lineDiscount, (v) => updateItem(item.key, { lineDiscount: v }))} className={inputClass} />
                </label>
              </div>
              <p className="mt-2 text-right text-sm text-navy-700">
                Line total: <span className="font-medium text-navy-950">{formatMoney(item.quantity * item.unitPrice - item.lineDiscount)}</span>
              </p>
            </div>
          ))}
        </div>
      </section>
      )}

      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-500">Payment options</h2>
        <p className="mb-3 text-sm text-navy-700">Choose how the customer can pay. You can check the payment instructions on the saved draft before issuing it.</p>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:gap-4">
          {PAYMENT_OPTION_VALUES.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm text-navy-900">
              <input
                type="radio"
                name="paymentOption"
                checked={value.paymentOption === option}
                onChange={() => setValue((v) => ({ ...v, paymentOption: option }))}
              />
              {PAYMENT_OPTION_LABELS[option]}
            </label>
          ))}
        </div>
        {(value.paymentOption === 'stripe_payment_link' || value.paymentOption === 'both') && (
          <label>
            <span className={labelClass}>Stripe payment-link URL *</span>
            <input
              type="url"
              placeholder="https://buy.stripe.com/…"
              value={value.stripePaymentLinkUrl}
              onChange={(e) => setValue((v) => ({ ...v, stripePaymentLinkUrl: e.target.value }))}
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-navy-500">Must be a buy.stripe.com or checkout.stripe.com link. This never creates a charge automatically.</span>
          </label>
        )}
      </section>

      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-500">Service address & recipients</h2>
        <label className="mb-3 flex items-center gap-2 text-sm text-navy-900">
          <input
            type="checkbox"
            checked={serviceContactEnabled}
            onChange={(e) => setServiceContactEnabled(e.target.checked)}
          />
          The service was for a different person/address than the billing contact above
        </label>
        {serviceContactEnabled && (
          <div className="mb-3 grid grid-cols-1 gap-3 rounded-lg border border-silver-200 p-3 sm:grid-cols-2">
            <label>
              <span className={labelClass}>Service contact name</span>
              <input type="text" value={value.serviceContact.name ?? ''} onChange={(e) => setValue((v) => ({ ...v, serviceContact: { ...v.serviceContact, name: e.target.value } }))} className={inputClass} />
            </label>
            <label>
              <span className={labelClass}>Service contact email</span>
              <input type="email" value={value.serviceContact.email ?? ''} onChange={(e) => setValue((v) => ({ ...v, serviceContact: { ...v.serviceContact, email: e.target.value } }))} className={inputClass} />
            </label>
            <label>
              <span className={labelClass}>Service contact phone</span>
              <input type="tel" value={value.serviceContact.phone ?? ''} onChange={(e) => setValue((v) => ({ ...v, serviceContact: { ...v.serviceContact, phone: e.target.value } }))} className={inputClass} />
            </label>
            <StructuredAddressFields
              idPrefix="invoice-service"
              address={value.serviceContact.address ?? ''}
              postcode={value.serviceContact.postcode ?? ''}
              onAddressChange={(address) => setValue((v) => ({ ...v, serviceContact: { ...v.serviceContact, address } }))}
              onPostcodeChange={(postcode) => setValue((v) => ({ ...v, serviceContact: { ...v.serviceContact, postcode } }))}
              legend="Service address"
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={labelClass}>Invoice recipient email (optional override)</span>
            <input type="email" placeholder={value.customer.email || 'Defaults to billing email'} value={value.invoiceRecipientEmail} onChange={(e) => setValue((v) => ({ ...v, invoiceRecipientEmail: e.target.value }))} className={inputClass} />
            <span className="mt-1 block text-xs text-navy-500">e.g. send the invoice to an agency instead of the tenant.</span>
          </label>
          <label>
            <span className={labelClass}>Receipt recipient email (optional override)</span>
            <input type="email" placeholder={value.customer.email || 'Defaults to billing email'} value={value.receiptRecipientEmail} onChange={(e) => setValue((v) => ({ ...v, receiptRecipientEmail: e.target.value }))} className={inputClass} />
            <span className="mt-1 block text-xs text-navy-500">e.g. send the receipt to a landlord instead.</span>
          </label>
        </div>
      </section>

      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-navy-500">Discount, deposit & notes</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={labelClass}>Document discount (£)</span>
            <input type="number" min="0" step="0.01" readOnly={acceptedQuotation} value={value.documentDiscount} onChange={(e) => setValue((v) => ({ ...v, documentDiscount: Number(e.target.value) }))} className={inputClass} />
          </label>
          <label>
            <span className={labelClass}>Booking deposit received (£)</span>
            <input type="number" inputMode="decimal" min="0" step="0.01" readOnly={acceptedQuotation} value={value.depositApplied} onChange={(e) => setValue((v) => ({ ...v, depositApplied: Number(e.target.value) }))} className={inputClass} />
            {acceptedQuotation
              ? <span className="mt-1 block text-xs leading-5 text-navy-500">Only verified deposits count. Payments are checked again when you save.</span>
              : <span className="mt-1 block text-xs leading-5 text-navy-500">Enter only a booking deposit you have verified was received. Leave this at £0 if no deposit was paid. For a full payment, record it after issuing or <a href="/receipts/new" className="font-medium text-sky-600 hover:text-sky-700">create a receipt</a>.</span>}
          </label>
          <label className="sm:col-span-2">
            <span className={labelClass}>Payment terms</span>
            <input type="text" value={value.paymentTerms} onChange={(e) => setValue((v) => ({ ...v, paymentTerms: e.target.value }))} className={inputClass} />
          </label>
          <label className="sm:col-span-2">
            <span className={labelClass}>Work record & customer notes (printed on invoice and paid receipt)</span>
            <textarea value={value.customerNotes} onChange={(e) => setValue((v) => ({ ...v, customerNotes: e.target.value }))} rows={6} className="w-full rounded-lg border border-silver-300 px-3 py-2 text-base text-navy-950 outline-none focus:border-sky-500" />
            <span className="mt-1 block text-xs leading-5 text-navy-500">For an agency or landlord, include the rooms, items and tasks actually cleaned. Check the service date and address before issuing. The receipt is created once the invoice is fully paid.</span>
          </label>
          <div className="sm:col-span-2">
            <CleaningRecordBuilder serviceDate={value.serviceDate} descriptions={value.items.map(item => `${item.quantity} x ${item.description}`)} onAdd={text => setValue(v => ({ ...v, customerNotes: [v.customerNotes.trim(), text].filter(Boolean).join('\n\n') }))} />
          </div>
          <label className="sm:col-span-2">
            <span className={labelClass}>Internal notes (never printed)</span>
            <textarea value={value.internalNotes} onChange={(e) => setValue((v) => ({ ...v, internalNotes: e.target.value }))} rows={2} className="w-full rounded-lg border border-silver-300 px-3 py-2 text-base text-navy-950 outline-none focus:border-sky-500" />
          </label>
        </div>
      </section>

      <section className="mb-4 rounded-xl border border-silver-300 bg-white p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-500">Summary (preview — server recalculates on save)</h2>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-navy-700">Subtotal</dt><dd className="text-navy-950">{formatMoney(totals.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-navy-700">Total</dt><dd className="text-navy-950">{formatMoney(totals.total)}</dd></div>
          <div className="flex justify-between font-semibold"><dt className="text-navy-900">Amount due</dt><dd className="text-navy-950">{formatMoney(totals.amountDue)}</dd></div>
        </dl>
      </section>

      {(validationError || error) && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {validationError || error}
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            disabled={secondaryAction.disabled || dirty}
            className="min-h-11 rounded-lg border border-silver-300 px-4 text-sm font-medium text-navy-900 disabled:opacity-60"
          >
            {secondaryAction.label}
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || submissionBlocked || needsCustomerReview}
          className="min-h-11 flex-1 rounded-lg bg-navy-950 px-4 text-sm font-semibold text-white transition-colors hover:bg-navy-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Saving…' : submitLabel}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
