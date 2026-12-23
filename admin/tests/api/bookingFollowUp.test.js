import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';

const { verify, client } = vi.hoisted(() => ({ verify: vi.fn(), client: vi.fn() }));
vi.mock('../../api/_lib/adminAuth.js', () => ({ verifyAdminRequest: verify }));
vi.mock('../../api/_lib/supabaseAdmin.js', () => ({ getServiceClient: client }));

const { default: booking } = await import('../../api/bookings/[id].js');
const { default: dashboard } = await import('../../api/dashboard-summary.js');
const admin = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const id = '11111111-1111-4111-8111-111111111111';
const path = '/api/bookings/' + id + '?action=follow-up';
const weekly = '/api/dashboard-summary?view=weekly';
const evidence = { firstReplyAt: null, accepted: false, lost: false, reason: null, revision: 0 };
const row = { week_start: '2026-06-01', saved: 4, offered: 2, accepted: 1, paid: 0, replied: 1, confirmed: 1, lost: 1, unknown: 2 };

async function request(url, method = 'GET', body = null) {
  const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), { method, headers: {}, url });
  const res = {
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(raw) { this.body = JSON.parse(raw); },
  };
  await (url === weekly ? dashboard : booking)(req, res);
  expect(res.headers['Cache-Control']).toBe('no-store');
  return res;
}

describe('Internal follow-up API', () => {
  const rpc = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    verify.mockResolvedValue({ ok: true, admin: { id: admin } });
    client.mockReturnValue({ rpc });
  });

  it.each([[path, 'GET'], [path, 'POST'], [weekly, 'GET']])('checks staff access before reading or saving %s %s', async (url, method) => {
    verify.mockResolvedValue({ ok: false, status: 403, error: 'Denied' });
    expect((await request(url, method)).status).toBe(403);
    expect(client).not.toHaveBeenCalled();
  });

  it('returns only staff follow-up fields and no raw booking or admin data', async () => {
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({
      data: { ...evidence, first_reply_at: '2026-07-15T12:00:00+01:00', full_name: 'SECRET', updated_by: 'SECRET' },
    }) };
    client.mockReturnValue({ from: () => query });
    expect((await request(path)).body).toEqual({ ...evidence, firstReplyAt: '2026-07-15T11:00:00.000Z' });
  });

  it.each([
    { firstReplyAt: 'tomorrow' }, { firstReplyAt: '2099-01-01T11:00:00.000Z' },
    { firstReplyAt: '2026-02-31T11:00:00.000Z' }, { lost: true, reason: 'any free text' },
    { reason: 'price' }, { accepted: 1 }, { lost: 'false' }, { updatedBy: admin },
    { revision: -1 }, { revision: null }, { status: 'paid' },
  ])('rejects invalid or unrelated data %#', async change => {
    expect((await request(path, 'POST', { ...evidence, ...change })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('can record agreement followed by a loss with no reason, only as the verified admin', async () => {
    rpc.mockResolvedValue({ data: 1 });
    const input = { ...evidence, accepted: true, lost: true };
    expect((await request(path, 'POST', input)).body).toEqual({ ...input, revision: 1 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('save_booking_follow_up', {
      p_booking_id: id, p_admin_id: admin, p_revision: 0, p_first_reply_at: null, p_accepted: true, p_lost: true, p_reason: null,
    });
  });

  it.each([['PT409', 409], ['23514', 400], ['P0002', 404], ['42501', 403], ['unrelated', 503]])('handles %s without leaking the database error', async (code, status) => {
    rpc.mockResolvedValue({ error: { code, message: 'PRIVATE DETAILS' } });
    const result = await request(path, 'POST', evidence);
    expect(result.status).toBe(status);
    expect(JSON.stringify(result.body)).not.toContain('PRIVATE DETAILS');
  });

  it('projects aggregates only and never substitutes zero for incomplete evidence', async () => {
    rpc.mockResolvedValueOnce({ data: [{ ...row, booking_id: id }] }).mockResolvedValueOnce({ data: [{ ...row, unknown: null }] });
    const result = await request(weekly);
    expect(result.body.weeks[0]).toMatchObject({ weekStart: '2026-06-01', saved: 4, unknown: 2 });
    expect(JSON.stringify(result.body)).not.toContain(id);
    expect((await request(weekly)).status).toBe(503);
  });
});
