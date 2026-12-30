import { type ReactNode } from 'react';
import { optionPrice, toQuotationDocument, type QuotationForm } from '../lib/quotation';

const field = 'mt-1 block min-h-11 w-full rounded-lg border border-silver-300 bg-white px-3 py-2 text-base text-navy-950 focus:border-sky-600 focus:ring-1 focus:ring-sky-600';
const button = 'min-h-11 rounded-lg border border-silver-300 bg-white px-3 text-sm font-medium text-navy-950 disabled:opacity-40';
const card = 'rounded-xl border border-silver-300 bg-white p-4 sm:p-5';
type Option = QuotationForm['options'][number];
type Item = Option['items'][number];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 text-sm font-medium text-navy-900">{label}{children}</label>;
}

function newItem(): Item {
  return { description: '', quantity: '1', price: '', discount: '' };
}

export default function QuotationFields({ form, onChange, busy }: { form: QuotationForm; onChange: (next: QuotationForm) => void; busy: boolean }) {
  function setText(key: Exclude<keyof QuotationForm, 'options'>, value: string) {
    onChange({ ...form, [key]: value });
  }
  function changeOption(index: number, next: Option) {
    onChange({ ...form, options: form.options.map((opt, i) => i === index ? next : opt) });
  }
  function changeItem(index: number, line: number, patch: Partial<Item>) {
    const option = form.options[index];
    changeOption(index, { ...option, items: option.items.map((item, i) => i === line ? { ...item, ...patch } : item) });
  }
  function totalOf(option: Option) {
    try { return optionPrice(toQuotationDocument({ ...form, options: [option] }).options[0]); }
    catch { return 'Check quantities and prices'; }
  }
  function addAlternative() {
    const name = ['A', 'B', 'C', 'D', 'E', 'F'].map(letter => 'Option ' + letter).find(label => !form.options.some(option => option.name === label));
    onChange({ ...form, options: [...form.options, { name: name || 'Alternative', items: [newItem()] }] });
  }
  const lines = form.options.reduce((count, opt) => count + opt.items.length, 0);

  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <section className={card}>
      <h2 className="mb-3 font-semibold text-navy-950">Customer and property</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer or company"><input autoComplete="off" className={field} value={form.customerName} onChange={e => setText('customerName', e.target.value)} /></Field>
        <Field label="Email for quotation"><input type="email" className={field} value={form.customerEmail} onChange={e => setText('customerEmail', e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Property address"><textarea rows={2} className={field} value={form.address} onChange={e => setText('address', e.target.value)} /></Field></div>
      </div>
      <details className="mt-3 border-t border-silver-200 pt-3" open={Boolean(form.billingName || form.billingEmail || form.billingAddress) || undefined}>
        <summary className="min-h-8 cursor-pointer font-medium text-navy-950">Different billing details</summary>
        <p className="mb-3 text-sm text-navy-700">The quotation goes to the contact above. The billing name and address appear on the PDF. The accounts email is for the invoice draft only.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Bill to"><input className={field} value={form.billingName ?? ''} onChange={e => setText('billingName', e.target.value)} /></Field>
          <Field label="Accounts email"><input type="email" className={field} value={form.billingEmail ?? ''} onChange={e => setText('billingEmail', e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label="Billing address"><textarea rows={2} className={field} value={form.billingAddress ?? ''} onChange={e => setText('billingAddress', e.target.value)} /></Field></div>
        </div>
      </details>
    </section>
    <section className={card}>
      <h2 className="mb-3 font-semibold text-navy-950">Work to be quoted</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Service"><input className={field} value={form.service} onChange={e => setText('service', e.target.value)} /></Field>
        <Field label="Valid until"><input type="date" className={field} value={form.validUntil} onChange={e => setText('validUntil', e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Included work"><textarea rows={3} className={field} value={form.scope} onChange={e => setText('scope', e.target.value)} /></Field></div>
      </div>
    </section>

    {form.options.map((option, index) => <section key={index} className={card} aria-label={'Pricing option ' + (index + 1)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-navy-950">{form.options.length === 1 ? 'Price breakdown' : 'Pricing option ' + (index + 1)}</h2>
        {form.options.length > 1 && <button type="button" className={button} onClick={() => onChange({ ...form, options: form.options.filter((_, i) => i !== index) })}>Remove option</button>}
      </div>
      <Field label="Option name"><input className={field} value={option.name} onChange={e => changeOption(index, { ...option, name: e.target.value })} /></Field>
      <ol className="mt-2 divide-y divide-silver-200">
        {option.items.map((item, line) => <li key={line} className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_7rem_7.5rem_auto] items-end">
          <div className="col-span-2 sm:col-span-1"><Field label="Description"><input className={field} value={item.description} onChange={e => changeItem(index, line, { description: e.target.value })} /></Field></div>
          <Field label="Quantity"><input type="number" min="0.01" max="1000" step="0.01" className={field} value={item.quantity} onChange={e => changeItem(index, line, { quantity: e.target.value })} /></Field>
          <Field label="Unit price (£)"><input inputMode="decimal" className={field} value={item.price} onChange={e => changeItem(index, line, { price: e.target.value })} /></Field>
          <Field label="Line discount (£)"><input inputMode="decimal" placeholder="0.00" className={field} value={item.discount} onChange={e => changeItem(index, line, { discount: e.target.value })} /></Field>
          {option.items.length > 1 && <button type="button" className={button} aria-label={'Remove item ' + (line + 1)} onClick={() => changeOption(index, { ...option, items: option.items.filter((_, i) => i !== line) })}>Remove</button>}
        </li>)}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-silver-200 pt-3">
        <button type="button" className={button} disabled={option.items.length >= 40 || lines >= 100} onClick={() => changeOption(index, { ...option, items: [...option.items, newItem()] })}>Add item</button>
        <p className="text-sm text-navy-700">Option total <strong className="ml-2 text-lg text-navy-950">{totalOf(option)}</strong></p>
      </div>
    </section>)}
    <button type="button" className={button} disabled={form.options.length >= 6 || lines >= 100} onClick={addAlternative}>Add alternative option</button>
    <details className={card}>
      <summary className="min-h-8 cursor-pointer font-semibold text-navy-950">Exclusions and quotation terms</summary>
      <div className="mt-3 grid gap-3"><Field label="Excluded work"><textarea rows={2} className={field} value={form.exclusions} onChange={e => setText('exclusions', e.target.value)} /></Field>
        <Field label="Quotation terms"><textarea rows={3} className={field} value={form.terms} onChange={e => setText('terms', e.target.value)} /></Field>
        <Field label="Payment terms (optional)"><textarea rows={2} className={field} value={form.paymentTerms ?? ''} onChange={e => setText('paymentTerms', e.target.value)} /></Field>
        <p className="text-sm text-navy-700">Payment terms appear on this quotation and carry over to the invoice draft. Leaving this blank keeps your usual invoice terms.</p>
      </div>
    </details>
  </fieldset>;
}
