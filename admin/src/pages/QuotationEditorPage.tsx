import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ErrorState from '../components/ErrorState';
import Modal from '../components/Modal';
import CompletionReportNavigationGuard from '../components/CompletionReportNavigationGuard';
import QuotationFields from '../components/QuotationFields';
import { authFetch, authFetchBlob, ApiError } from '../lib/authFetch';
import { displayDate, optionPrice, quotationExpired, quotationStatusLabel, quotationUrl, toQuotationDocument, toQuotationForm, type QuotationForm } from '../lib/quotation';
import type { Quotation, QuotationDocument } from '../types/quotation';
import { formatMoney } from '../lib/format';

const primary = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-navy-950 px-4 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-silver-300 bg-white px-4 text-sm font-semibold text-navy-900 disabled:opacity-50';
type Action = 'issue' | 'send' | 'record_acceptance' | 'revise' | 'confirm_delivery';
const labels: Record<Action, string> = {
  issue: 'Issue quotation', send: 'Email quotation', record_acceptance: 'Record acceptance',
  revise: 'Create revised draft', confirm_delivery: 'Mark delivery verified',
};

export default function QuotationEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const bookingId = params.get('bookingId');
  const requestId = params.get('requestId');
  return <Editor key={[id, bookingId, requestId].join('/')} id={id} bookingId={bookingId} requestId={requestId} />;
}

function Editor({ id, bookingId, requestId }: { id?: string; bookingId: string | null; requestId: string | null }) {
  const navigate = useNavigate();
  const [record, setRecord] = useState<Quotation | null>(null);
  const [form, setForm] = useState<QuotationForm | null>(null);
  const [saved, setSaved] = useState('');
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshNeeded, setRefreshNeeded] = useState(false);
  const [firstSaveUncertain, setFirstSaveUncertain] = useState(false);
  const [dialog, setDialog] = useState<Action | 'discard' | null>(null);
  const [optionIndex, setOptionIndex] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const busyRef = useRef(false);
  const allowNavigation = useRef(false);
  const operationId = useRef('');
  const path = quotationUrl({ id });
  const editable = !record || record.status === 'draft';
  const dirty = editable && form !== null && JSON.stringify(form) !== saved;

  const showDocument = useCallback((doc: QuotationDocument) => {
    const next = toQuotationForm(doc);
    setForm(next); setSaved(JSON.stringify(next)); setPdfUrl('');
  }, []);
  const showRecord = useCallback((q: Quotation) => {
    setRecord(q); showDocument(q.document); setRefreshNeeded(false);
  }, [showDocument]);
  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError(''); setError(''); setNotice(''); setDialog(null); setPdfUrl('');
    const request = id
      ? authFetch<{ quotation: Quotation }>(path).then(({ quotation }) => {
        if (active) showRecord(quotation);
      })
      : authFetch<{ document: QuotationDocument }>(quotationUrl({ defaults: '1', bookingId, requestId })).then(({ document }) => {
        if (active) showDocument(document);
      });
    request.catch(reason => {
      if (active) setLoadError(reason instanceof Error ? reason.message : 'Could not load quotation details.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, bookingId, requestId, path, reload, showDocument, showRecord]);

  useEffect(() => {
    if (!dirty && !busy) return;
    function guard(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ''; }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, busy]);
  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  async function run(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try { await fn(); }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete this action.');
      if (record && e instanceof ApiError && (e.status === 0 || e.status === 409 || e.status >= 500)) {
        setRefreshNeeded(true);
      }
    } finally { busyRef.current = false; setBusy(false); }
  }
  function openDetails(q: Quotation) {
    allowNavigation.current = true;
    navigate('/quotations/' + q.id, { replace: true });
  }
  async function save() {
    if (!form) return;
    const document = toQuotationDocument(form);
    if (!operationId.current) operationId.current = crypto.randomUUID();
    try {
      const response = await authFetch<{ quotation: Quotation }>(path, {
        method: record ? 'PATCH' : 'POST',
        body: JSON.stringify(record ? { revision: record.revision, document } : {
          operationId: operationId.current, bookingId, requestId, document,
        }),
      });
      if (!record) { openDetails(response.quotation); return; }
      showRecord(response.quotation); setNotice('Draft saved.');
    } catch (e) {
      if (!record && e instanceof ApiError && (e.status === 0 || e.status === 409 || e.status >= 500)) {
        setFirstSaveUncertain(true);
      }
      throw e;
    }
  }
  async function checkFirstSave() {
    try {
      const { quotation } = await authFetch<{ quotation: Quotation }>(quotationUrl({ id: operationId.current }));
      openDetails(quotation);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      setFirstSaveUncertain(false);
      setNotice('No saved draft found. You can retry with these details.');
    }
  }
  async function act(action: Action) {
    if (!record) return;
    const { quotation } = await authFetch<{ quotation: Quotation }>(path, {
      method: 'POST', body: JSON.stringify({
        action, revision: record.revision,
        ...(action === 'send' ? { confirmedRecipient: record.document.customerEmail } : {}),
        ...(action === 'record_acceptance' ? { acceptedOption: Number(optionIndex) } : {}),
        ...(action === 'confirm_delivery' ? { confirmed: true } : {}),
      }),
    });
    setDialog(null);
    if (quotation.id !== record.id) { openDetails(quotation); return; }
    showRecord(quotation);
    const messages: Record<Action, string> = { issue: 'Official quotation issued.', send: 'Quotation emailed.', record_acceptance: 'Customer acceptance recorded.', confirm_delivery: 'Delivery verified.', revise: 'Revised draft created.' };
    setNotice(messages[action]);
  }
  async function preparePdf() {
    if (!record) return;
    const blob = await authFetchBlob(quotationUrl({ id, format: 'pdf', revision: String(record.revision) }));
    setPdfUrl(URL.createObjectURL(blob));
  }
  function openDialog(action: Action) {
    setError(''); setOptionIndex(record?.document.options.length === 1 ? '0' : ''); setDialog(action);
  }

  if (loadError) return <div className="p-4"><ErrorState message={loadError} onRetry={() => setReload(n => n + 1)} /></div>;
  if (loading || !form) return <p role="status" className="p-6">Loading quotation…</p>;
  const status = record?.status;
  const issuedOrSent = status === 'issued' || status === 'sent';
  const expired = quotationExpired(record?.document.validUntil);
  const canAccept = issuedOrSent && !expired;
  const canRevise = issuedOrSent || status === 'send_uncertain';
  const frozen = Boolean(record && !editable);
  return <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
    <CompletionReportNavigationGuard dirty={dirty} busy={busy} allowNavigation={allowNavigation} documentLabel="quotation" />
    <Link className="mb-2 inline-flex min-h-11 items-center text-sm font-medium text-navy-700 underline" to="/quotations">All quotations</Link>
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-silver-300 pb-4">
      <div><h1 className="text-2xl font-semibold text-navy-950">{record?.reference || 'New quotation'}</h1>
        {record?.revisedFromId && <Link className="text-sm underline" to={'/quotations/' + record.revisedFromId}>View previous version</Link>}
        {record?.revisedToId && <Link className="ml-2 text-sm underline" to={'/quotations/' + record.revisedToId}>View next version</Link>}
        {!record && (bookingId || requestId) && <p className="mt-1 text-sm text-navy-700">Check the details from the request and add your price. Only include work you are proposing. The customer will see the scope in the PDF.</p>}
      </div>
      <span className="rounded-full bg-sky-50 px-3 py-1 text-sm font-semibold text-navy-900">{record ? quotationStatusLabel[record.status] : 'Draft'}</span>
    </header>
    {editable ? <QuotationFields form={form} busy={busy || refreshNeeded || firstSaveUncertain} onChange={value => { setForm(value); setNotice(''); setPdfUrl(''); }} />
      : record && <QuotationSummary quotation={record} />}
    {error && <p role="alert" className="my-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="my-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {firstSaveUncertain && <div className="my-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>Check whether the draft was saved before making further edits.</p>
      <button className={secondary + ' mt-2'} disabled={busy} onClick={() => void run(checkFirstSave)}>Check saved draft</button>
    </div>}
    {issuedOrSent && expired && <p className="my-3 rounded-lg bg-amber-50 p-3 text-sm">This quotation has expired. Create a revised draft before sending it or recording acceptance.</p>}
    {refreshNeeded && <div className="my-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>Check the latest saved version before trying again.</p>
      <button className={secondary + ' mt-2'} onClick={() => dirty ? setDialog('discard') : setReload(n => n + 1)}>Reload quotation</button>
    </div>}
    {status === 'send_uncertain' && <p className="my-3 rounded-lg bg-amber-50 p-3 text-sm">Check the sending inbox for this quotation before recording delivery.</p>}
    <div className="mt-5 flex flex-wrap gap-2">
      {editable && <button className={primary} disabled={busy || firstSaveUncertain || refreshNeeded || (!!record && !dirty)} onClick={() => void run(save)}>Save draft</button>}
      {record && !dirty && <button className={secondary} disabled={busy} onClick={() => void run(preparePdf)}>{pdfUrl ? 'Refresh PDF' : 'Prepare PDF preview'}</button>}
      {record && editable && !dirty && <button className={primary} disabled={busy || refreshNeeded} onClick={() => openDialog('issue')}>Issue quotation</button>}
      {status === 'issued' && !expired && record?.document.customerEmail && <button className={primary} disabled={busy || refreshNeeded} onClick={() => openDialog('send')}>Email quotation</button>}
      {(status === 'send_uncertain' || status === 'sending') && <button className={secondary} disabled={busy || refreshNeeded} onClick={() => openDialog('confirm_delivery')}>Mark delivery verified</button>}
      {canAccept && <button className={secondary} disabled={busy || refreshNeeded} onClick={() => openDialog('record_acceptance')}>Record acceptance</button>}
      {canRevise && <button className={secondary} disabled={busy || refreshNeeded} onClick={() => openDialog('revise')}>Create revised draft</button>}
      {status === 'accepted' && record?.canCreateInvoice && <Link className={primary} to={'/invoices/new?quotationId=' + id}>Open invoice draft</Link>}
    </div>
    {pdfUrl && <div role="status" className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-silver-300 bg-white px-4 py-2">
      <span className="text-sm font-semibold">{frozen ? 'Official PDF ready' : 'Draft PDF ready'}</span>
      <a className="inline-flex min-h-11 items-center text-sm underline" href={pdfUrl} target="_blank" rel="noopener noreferrer">Open PDF preview</a>
      <a className="inline-flex min-h-11 items-center text-sm underline" href={pdfUrl} download={(record?.reference || 'VVE-quotation') + (frozen ? '' : '-draft') + '.pdf'}>Download PDF</a>
    </div>}
    {editable && (!record || dirty) && <p className="mt-2 text-sm text-navy-700">Save the draft to preview the PDF.</p>}
    {dialog && <Modal titleId="quotation-action" title={dialog === 'discard' ? 'Reload and discard unsaved edits?' : labels[dialog]} onClose={() => { if (!busy) setDialog(null); }}>
      {dialog === 'issue' && <p>Issuing freezes the customer details, scope, prices and expiry on this version. You can then email the PDF or download it.</p>}
      {dialog === 'send' && <p>Send <strong>{record?.reference}</strong> with its official PDF attached to <strong className="break-all">{record?.document.customerEmail}</strong>?</p>}
      {dialog === 'record_acceptance' && <><p>Record this only after the customer has accepted the quotation. The booking keeps its current status.</p>
        <label className="mt-3 block font-medium">Accepted option<select className="mt-1 min-h-11 w-full rounded-lg border border-silver-300 px-2" value={optionIndex} onChange={e => setOptionIndex(e.target.value)}>
          <option value="">Choose the option the customer accepted</option>
          {record?.document.options.map((option, i) => <option value={i} key={i}>{option.name} · {optionPrice(option)}</option>)}
        </select></label></>}
      {dialog === 'revise' && <p>A new draft will start from this quotation. This issued version will be retained as superseded.</p>}
      {dialog === 'confirm_delivery' && <p>Confirm that you checked the sending inbox and found this quotation sent to <strong className="break-all">{record?.document.customerEmail}</strong>.</p>}
      {dialog === 'discard' && <p>Your current edits will be replaced by the latest saved version.</p>}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button className={secondary} disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
        <button className={primary} disabled={busy || (dialog === 'record_acceptance' && optionIndex === '') || (dialog !== 'discard' && refreshNeeded)} onClick={() => {
          if (dialog === 'discard') { setDialog(null); setReload(n => n + 1); }
          else void run(() => act(dialog));
        }}>{dialog === 'discard' ? 'Reload latest' : dialog === 'send' ? 'Confirm and send' : labels[dialog]}</button>
      </div>
    </Modal>}
  </div>;
}

function QuotationSummary({ quotation }: { quotation: Quotation }) {
  const doc = quotation.document;
  return <section className="space-y-4 rounded-xl border border-silver-300 bg-white p-4 sm:p-6" aria-label="Quotation details">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="text-xl font-semibold">{doc.customerName}</h2><p className="whitespace-pre-line text-sm">{doc.address}</p><p className="break-all text-sm">{doc.customerEmail}</p></div>
      <div className="text-sm"><p>Issued {displayDate(quotation.issuedAt)}</p><p>Valid until {displayDate(doc.validUntil)}</p>{quotation.sentAt && <p>Emailed {displayDate(quotation.sentAt)}</p>}</div>
    </div>
    {(doc.billingName || doc.billingAddress || doc.billingEmail) && <div><h3 className="font-semibold">Billing details</h3>
      <p className="whitespace-pre-line break-words text-sm">{[doc.billingName, doc.billingAddress].filter(Boolean).join('\n')}</p>
      {doc.billingEmail && <p className="break-all text-sm">Invoice email only · {doc.billingEmail}</p>}</div>}
    <div><h3 className="font-semibold">{doc.service}</h3><p className="whitespace-pre-line break-words text-sm">{doc.scope}</p></div>
    {doc.options.map((option, i) => <div key={i} className="border-t border-silver-200 pt-3"><div className="flex flex-wrap justify-between gap-2">
      <h3 className="font-semibold">{option.name}{quotation.status === 'accepted' && quotation.acceptedOption === i ? ' · Accepted' : ''}</h3>
      <strong>{optionPrice(option)}</strong></div>
      <ul className="mt-1 text-sm">{option.items.map((item, j) => <li key={j} className="flex flex-wrap justify-between gap-2 py-1"><span className="min-w-0 break-words">{item.description}</span>
        <span>{item.quantity} × {item.unitPence === null ? 'Awaiting price' : formatMoney(item.unitPence / 100)}{item.discountPence ? ' − ' + formatMoney(item.discountPence / 100) : ''}</span></li>)}</ul>
    </div>)}
    {doc.exclusions && <div><h3 className="font-semibold">Excluded work</h3><p className="whitespace-pre-line break-words text-sm">{doc.exclusions}</p></div>}
    {doc.paymentTerms && <div><h3 className="font-semibold">Payment terms</h3><p className="whitespace-pre-line break-words text-sm">{doc.paymentTerms}</p></div>}
    {doc.terms && <div><h3 className="font-semibold">Quotation terms</h3><p className="whitespace-pre-line break-words text-sm">{doc.terms}</p></div>}
  </section>;
}
