import { readJsonBody } from './body.js';

const reasons = new Set(['price', 'availability', 'alternative', 'plans_changed', 'other']);
const fields = ['firstReplyAt', 'accepted', 'lost', 'reason', 'revision'];

function isEvidence(input) {
  if (!input || typeof input !== 'object' || Object.keys(input).some(key => !fields.includes(key))) return false;
  const { firstReplyAt, accepted, lost, reason, revision } = input;
  if (typeof accepted !== 'boolean' || typeof lost !== 'boolean') return false;
  if (reason !== null && (!lost || !reasons.has(reason))) return false;
  if (!Number.isInteger(revision) || revision < 0 || revision > 2147483646) return false;
  if (firstReplyAt === null) return true;
  if (typeof firstReplyAt !== 'string' || !Number.isFinite(Date.parse(firstReplyAt))) return false;
  return new Date(firstReplyAt).toISOString() === firstReplyAt && Date.parse(firstReplyAt) <= Date.now();
}

// Called only after the existing booking handler has checked admin access and UUID.
export async function handleBookingFollowUp(req, res, headers, db, id, adminId) {
  const send = (status, payload) => {
    res.writeHead(status, headers);
    return res.end(JSON.stringify(payload));
  };
  const unavailable = () => send(503, { error: 'Follow-up information is unavailable. Reload and check the saved record.' });
  const missing = () => send(404, { error: 'This booking is unavailable for follow-up.' });
  try {
    if (req.method === 'GET') {
      const { data, error } = await db.from('booking_follow_up_candidates')
        .select('first_reply_at,accepted,lost,reason,revision').eq('id', id).maybeSingle();
      if (error) return unavailable();
      if (!data) return missing();
      const record = {
        firstReplyAt: data.first_reply_at === null ? null : new Date(data.first_reply_at).toISOString(),
        accepted: data.accepted, lost: data.lost, reason: data.reason, revision: data.revision,
      };
      return isEvidence(record) ? send(200, record) : unavailable();
    }
    const input = await readJsonBody(req, 1024).catch(() => null);
    if (!isEvidence(input)) return send(400, { error: 'Check the reply time, agreement and loss details.' });
    const { data, error } = await db.rpc('save_booking_follow_up', {
      p_booking_id: id, p_admin_id: adminId, p_revision: input.revision, p_first_reply_at: input.firstReplyAt,
      p_accepted: input.accepted, p_lost: input.lost, p_reason: input.reason,
    });
    if (error?.code === 'P0002') return missing();
    if (error?.code === '42501') return send(403, { error: 'Staff access required.' });
    if (error?.code === 'PT409') return send(409, { error: 'Another update was saved. Reload the record before editing again.' });
    if (error?.code === '23514') return send(400, { error: 'Check the reply time against the request date and review the booking status before recording a loss.' });
    if (error || data !== input.revision + 1) return unavailable();
    return send(200, { ...input, revision: data });
  } catch {
    return unavailable();
  }
}

const measures = ['saved', 'offered', 'accepted', 'paid', 'replied', 'confirmed', 'lost', 'unknown'];

export async function weeklyBookings(db) {
  const { data, error } = await db.rpc('weekly_booking_follow_up');
  if (error || !Array.isArray(data) || !data.length) throw new Error('Missing weekly totals');
  const weeks = data.map(row => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.week_start) ||
        measures.some(key => !Number.isSafeInteger(row[key]) || row[key] < 0 || row[key] > row.saved) ||
        row.confirmed + row.lost + row.unknown !== row.saved) throw new Error('Invalid weekly totals');
    return { weekStart: row.week_start, ...Object.fromEntries(measures.map(key => [key, row[key]])) };
  });
  return { weeks };
}
