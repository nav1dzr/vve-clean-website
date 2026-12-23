import { describe, it, expect, vi } from 'vitest';
import { listCustomerEmails, previewCustomerEmail, sendCustomerEmail } from '../../../api/_lib/customerEmails.js';
import { GOOGLE_REVIEW_URL } from '../../../../shared/googleReview.js';
const id = 'd8fcd148-106b-434e-98df-450a69eeabf1';
const input = { id, recipient: 'client@example.com', subject: 'Quotation', body: 'An agreed quotation.', style: 'simple' };
function database() {
  const rows = new Map();
  let failUpdate = 0;
  const db = { rows, failNextUpdate() { failUpdate++; },
    async rpc(name, params) {
      expect(name).toBe('claim_customer_review_email');
      expect(params.p_review_url).toBe(GOOGLE_REVIEW_URL);
      const draft = rows.get(params.p_draft_id);
      expect(draft.customer_id).toBe(params.p_customer_id);
      expect(draft.recipient).toBe(params.p_recipient);
      expect(draft.content_hash).toBe(params.p_content_hash);
      const prev = [...rows.values()].filter(row => row.customer_id === draft.customer_id &&
        row.status !== 'draft' && row.body.includes(GOOGLE_REVIEW_URL))
        .sort((a, b) => b.attempted_at.localeCompare(a.attempted_at))[0];
      if (draft.status !== 'draft') return { data: 'duplicate' };
      if ((prev?.id || null) !== params.p_previous_review_id) return { data: 'changed' };
      if (prev?.status === 'sending') return { data: 'pending' };
      Object.assign(draft, { status: 'sending', attempted_at: new Date().toISOString() });
      return { data: 'claimed' };
    },
    from() {
    let insert, update, fields, limit, filters = [], clauses = [], sort = [];
    const q = { select(value) { fields = value; return q; }, insert(value) { insert = value; return q; }, update(value) { update = value; return q; },
      neq(key, value) { clauses.push(row => row[key] !== value); return q; },
      like(key, value) { clauses.push(row => row[key].includes(value.slice(1, -1))); return q; },
      order(key) { sort.push(key); return q; }, limit(n) { limit = n; return q; },
      eq(key, value) { filters.push([key,value]); return q; }, single() { return q; }, maybeSingle() { return q; },
      then(resolve) {
        if (insert) {
          if (rows.has(insert.id)) return Promise.resolve({ data: null, error: { code: '23505' } }).then(resolve);
          const row = { ...insert, status: 'draft', created_at: new Date().toISOString(), attempted_at: null, accepted_at: null };
          rows.set(row.id, row); return Promise.resolve({ data: { ...row }, error: null }).then(resolve);
        }
        if (update && failUpdate) { failUpdate--; return Promise.resolve({ data: null, error: {} }).then(resolve); }
        const matches = [...rows.values()].filter(value => filters.every(([key,v]) => value[key] === v));
        if (limit) {
          const sorted = matches.filter(row => clauses.every(fn => fn(row)));
          for (const key of sort.reverse()) sorted.sort((a, b) => (b[key] || '').localeCompare(a[key] || ''));
          const page = sorted.slice(0, limit).map(row => Object.fromEntries(fields.split(',').map(key => [key, row[key]])));
          return Promise.resolve({ data: limit === 1 ? (page[0] || null) : page, error: null }).then(resolve);
        }
        const row = matches[0];
        if (row && update) Object.assign(row, update);
        return Promise.resolve({ data: row ? { ...row } : null, error: null }).then(resolve);
      }
    }; return q;
  }};
  return db;
}
describe('manual correspondence sends', () => {
  it('blocks a second draft while sending, even if the new preview saw the pending send', async () => {
    const db = database();
    const deps = { send: vi.fn(), isConfigured: () => true };
    db.rows.set('pending', { id: 'pending', customer_id: 'a', status: 'sending', body: GOOGLE_REVIEW_URL });
    await previewCustomerEmail(db, 'a', 'owner', { ...input, body: GOOGLE_REVIEW_URL });
    const action = { id, confirmedRecipient: input.recipient, previousReviewId: 'pending' };
    expect(await sendCustomerEmail(db, 'a', action, deps)).toMatchObject({ status: 412, error: expect.stringMatching(/still being sent/) });
    db.rpc = async () => ({ error: { code: 'PGRST202' } });
    expect((await sendCustomerEmail(db, 'a', action, deps)).status).toBe(412);
    expect(db.rows.get(id).status).toBe('draft');
    expect(deps.send).not.toHaveBeenCalled();
  });
  it('claims only one of two separate review drafts for the same customer and history', async () => {
    const db = database();
    const other = '9bb6219d-87ce-463c-9700-394edf381c21';
    const deps = { isConfigured: () => true, send: vi.fn(async () => ({ ok: true })) };
    const send = draftId => sendCustomerEmail(db, 'customer-a', {
      id: draftId, confirmedRecipient: input.recipient, previousReviewId: null,
    }, deps);
    for (const draftId of [id, other]) {
      await previewCustomerEmail(db, 'customer-a', 'owner', { ...input, id: draftId, body: GOOGLE_REVIEW_URL });
    }
    const results = await Promise.all([send(id), send(other)]);
    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(results.filter(result => result.status === 412)).toHaveLength(1);
    expect([...db.rows.values()].map(row => row.status).sort()).toEqual(['accepted', 'draft']);
    await Promise.all([send(id), send(other)]);
    expect(deps.send).toHaveBeenCalledTimes(1);
  });
  it('checks older review attempts separately from the 20 latest drafts, scoped to this customer', async () => {
    const db = database();
    const older = { id: 'older', status: 'uncertain', attempted_at: '2026-01-01', created_at: '2026-01-01' };
    db.rows.set('older', { ...older, customer_id: 'customer-a', body: 'See ' + GOOGLE_REVIEW_URL });
    db.rows.set('other', { ...older, id: 'other', attempted_at: '2026-05-01', customer_id: 'customer-b', body: GOOGLE_REVIEW_URL });
    for (let i = 0; i < 21; i++) db.rows.set(String(i), {
      id: String(i), created_at: '2026-02-02', customer_id: 'customer-a', status: 'draft', body: GOOGLE_REVIEW_URL,
    });
    const history = await listCustomerEmails(db, 'customer-a');
    expect(history.emails).toHaveLength(20);
    expect(history.emails.every(row => row.status === 'draft')).toBe(true);
    expect(history.previousReview).toEqual(older);
    const preview = await previewCustomerEmail(db, 'customer-a', 'owner', { ...input, body: GOOGLE_REVIEW_URL });
    expect(preview.previousReview).toEqual(older);
    const deps = { send: vi.fn(async () => ({ ok: true })), isConfigured: () => true };
    const action = { id, confirmedRecipient: input.recipient, previousReviewId: older.id };
    db.rows.set('recent', { ...older, id: 'recent', attempted_at: '2026-03-01', customer_id: 'customer-a', status: 'accepted', body: GOOGLE_REVIEW_URL });
    expect((await sendCustomerEmail(db, 'customer-a', action, deps)).status).toBe(412);
    expect(deps.send).not.toHaveBeenCalled();
    expect(db.rows.get(id).status).toBe('draft');
    const result = await sendCustomerEmail(db, 'customer-a', { ...action, previousReviewId: 'recent' }, deps);
    expect(result.email.status).toBe('accepted');
    expect(deps.send).toHaveBeenCalledTimes(1);
  });
  it('saving/replaying a preview never sends and preserves the stored snapshot', async () => {
    const db = database();
    const a = await previewCustomerEmail(db, 'customer-a', 'owner', input);
    const b = await previewCustomerEmail(db, 'customer-a', 'owner', input);
    expect(a.ok).toBe(true); expect(b.html).toBe(a.html); expect(db.rows.size).toBe(1);
    expect(db.rows.get(id).status).toBe('draft');
    expect(a.email).not.toHaveProperty('content_hash');
  });
  it('rejects reused draft IDs with changed content or a different customer', async () => {
    const db = database(); await previewCustomerEmail(db, 'customer-a', 'owner', input);
    expect((await previewCustomerEmail(db, 'customer-a', 'owner', { ...input, body: 'Changed' })).status).toBe(409);
    expect((await previewCustomerEmail(db, 'customer-b', 'owner', input)).status).toBe(409);
    expect((await sendCustomerEmail(db, 'customer-b', { id, confirmedRecipient: input.recipient })).status).toBe(404);
  });
  it('atomically sends only once across concurrent attempts and retries', async () => {
    const db = database(); await previewCustomerEmail(db, 'customer-a', 'owner', input);
    const send = vi.fn(async () => ({ ok: true, messageId: 'provider-id' }));
    const deps = { send, isConfigured: () => true };
    await Promise.all([sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps), sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps)]);
    const repeated = await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps);
    expect(send).toHaveBeenCalledTimes(1); expect(repeated.email.status).toBe('accepted');
    expect(send.mock.calls[0][0].html).toBe(db.rows.get(id).html_snapshot);
    expect(send.mock.calls[0][0].messageId).toBe('<vve-customer-' + id + '@vveclean.co.uk>');
  });
  it('requires recipient confirmation and a configured mailer before claiming', async () => {
    const db = database(); await previewCustomerEmail(db, 'customer-a', 'owner', input);
    expect((await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: 'wrong@example.com' })).status).toBe(409);
    expect((await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, { isConfigured: () => false })).status).toBe(503);
    expect(db.rows.get(id).status).toBe('draft');
  });
  it('never retries an uncertain provider response', async () => {
    const db = database(); await previewCustomerEmail(db, 'customer-a', 'owner', input);
    const send = vi.fn(async () => { throw new Error('network'); });
    const deps = { send, isConfigured: () => true };
    const a = await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps);
    const b = await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps);
    expect(a.email.status).toBe('uncertain'); expect(b.duplicatePrevented).toBe(true); expect(send).toHaveBeenCalledTimes(1);
  });
  it('blocks retries if delivery succeeded but the status write was lost', async () => {
    const db = database(); await previewCustomerEmail(db, 'customer-a', 'owner', input);
    const send = vi.fn(async () => { db.failNextUpdate(); return { ok: true, messageId: 'sent' }; });
    const deps = { send, isConfigured: () => true };
    const result = await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps);
    expect(result.email.status).toBe('uncertain'); expect(db.rows.get(id).status).toBe('sending');
    await sendCustomerEmail(db, 'customer-a', { id, confirmedRecipient: input.recipient }, deps);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
