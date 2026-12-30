import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './fakeSupabase.js';
import { enquiriesHandler } from '../../../api/_lib/enquiries.js';

const { verifyAdminRequest, getServiceClient } = vi.hoisted(() => ({
  verifyAdminRequest: vi.fn(), getServiceClient: vi.fn(),
}));
vi.mock('../../../api/_lib/adminAuth.js', () => ({ verifyAdminRequest }));
vi.mock('../../../api/_lib/supabaseAdmin.js', () => ({ getServiceClient }));

const sample = {
  id: '123e4567-e89b-42d3-a456-426614174100', updated_at: '2026-12-23T12:01:00.000Z',
  attribution: { gclid: 'synthetic-click' }, marketing_opt_in: true, notes: 'Keep notes',
};
const payload = {
  id: sample.id, action: 'withdraw-measurement', expectedUpdatedAt: sample.updated_at, confirmWithdrawal: true,
};
async function withdraw(patch = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify({ ...payload, ...patch }))]);
  Object.assign(req, { method: 'POST', headers: {}, url: '/api/search?resource=enquiries' });
  const res = { writeHead(status) { this.status = status; }, end(raw) { this.body = JSON.parse(raw); } };
  await enquiriesHandler(req, res);
  return res;
}
let db;
beforeEach(() => {
  vi.resetAllMocks();
  db = createFakeSupabase({ contact_enquiries: [sample] });
  verifyAdminRequest.mockResolvedValue({ ok: true });
  getServiceClient.mockReturnValue(db);
});
describe('staff withdrawal for a web enquiry', () => {
  it('requires a signed-in operator and explicit confirmation on the latest revision', async () => {
    verifyAdminRequest.mockResolvedValueOnce({ ok: false, status: 403, error: 'Access denied' });
    expect((await withdraw()).status).toBe(403);
    expect(getServiceClient).not.toHaveBeenCalled();
    expect((await withdraw({ confirmWithdrawal: false })).status).toBe(400);
    expect((await withdraw({ expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).status).toBe(409);
    expect(db._tables.contact_enquiries).toEqual([sample]);
  });
  it('clears only attribution and never returns a match identifier', async () => {
    const response = await withdraw({ notes: 'other', marketingOptIn: false });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    expect(db._tables.contact_enquiries[0]).toMatchObject({ attribution: {}, notes: sample.notes, marketing_opt_in: true });
    expect(db._tables.contact_enquiries[0].attribution).toEqual({});
  });
});
