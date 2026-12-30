import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION } from '../../src/lib/consentVersion';
import { publicEnquiryPath, validatedEnquiryAttribution } from '../../admin/api/_lib/enquiryAttribution.js';
import { saveEnquiry, validateEnquiry } from '../../admin/api/_lib/enquiries.js';

const now = Date.parse('2026-12-23T10:00:00.000Z');
const at = new Date(now - 60000).toISOString();
const grant = { advertising: true, version: CONSENT_VERSION, recorded_at: at };
const allowed = { first_touch_at: at, measurement_consent: grant, gclid: 'test-click', first_source: 'google-ads' };
const form = { fullName: 'Synthetic Test', email: 'test@example.invalid', message: 'Please quote', marketingOptIn: true,
  sourcePage: '/contact', requestKey: 'a3028984-05aa-49e2-9657-553fe98a491f' };
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('enquiry attribution consent boundary', () => {
  it.each([null, {}, false, { ...grant, version: 'invalid' }, { ...grant, advertising: 'true' },
    { ...grant, advertising: false }, { ...grant, withdrawn_at: at },
    { ...grant, recorded_at: '2026-02-29T10:00:00.000Z' }, { ...grant, recorded_at: new Date(now + 60001).toISOString() }])
  ('refuses a missing or unusable grant %#', proof => {
    expect(validatedEnquiryAttribution({ ...allowed, measurement_consent: proof }, now)).toEqual({});
  });
  it('drops test, withdrawn, stale and unknown first touch data', () => {
    for (const patch of [{ measurement_is_test: true }, { measurement_consent_withdrawn_at: at },
      { first_touch_at: null }, { first_touch_at: new Date(now - 30 * 86400000).toISOString() }]) {
      expect(validatedEnquiryAttribution({ ...allowed, ...patch }, now)).toEqual({});
    }
  });
  it.each(['gclid', 'gbraid', 'wbraid'])('accepts only the selected %s and approved campaign fields', key => {
    const data = { ...allowed, gclid: null, [key]: 'sample_1~', utm_medium: 'paid-search',
      landing_page: '/after-builders-cleaning-london/?x=private#details', utm_campaign: 'test@example.invalid',
      utm_term: '07123456789', full_name: 'redact', postcode: 'redact', message: 'redact', customer: form };
    expect(validatedEnquiryAttribution(data, now)).toEqual({
      schema_version: 1, first_touch_at: at, measurement_consent: grant, first_source: 'google-ads',
      [key]: 'sample_1~', utm_medium: 'paid-search', landing_page: '/after-builders-cleaning-london/',
    });
  });
  it('rejects ambiguous and malformed clicks, private pages and tracking URLs', () => {
    for (const patch of [{ wbraid: 'other' }, { gclid: 'bad click' }, { gclid: 'X'.repeat(201) }, { gclid: '07123456789' }]) {
      expect(validatedEnquiryAttribution({ ...allowed, ...patch }, now)).toEqual({
        schema_version: 1, first_touch_at: at, measurement_consent: grant, first_source: 'google-ads',
      });
    }
    for (const path of ['/manage-booking/token', '/foo/123456789', '/booking/secret', '/contact/jane-smith',
      'https://example.invalid', '/manage%2Dbooking/key']) {
      expect(publicEnquiryPath(path)).toBe('');
    }
    expect(publicEnquiryPath('/blog/cleaning-guide?private=1')).toBe('/blog/cleaning-guide');
  });
  it.each(['/contact', '/after-builders-cleaning-london'])('keeps contact details out of campaign fields on %s', sourcePage => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now);
    vi.stubEnv('VERCEL_ENV', 'production');
    const submission = { ...form, sourcePage, phone: '020 7946 0123', email: 'test.user@example.invalid',
      attribution: { ...allowed, utm_source: 'google', utm_campaign: 'synthetic-test', utm_term: 'SW1A-1AA',
        utm_medium: '020-7946-0123', utm_content: 'Test.User', last_source: 'Please_quote',
        landing_page: '/blog/synthetic-test', gclid: form.requestKey } };
    const saved = validateEnquiry(submission);
    expect(saved.attribution).toEqual({ schema_version: 1, first_touch_at: at, measurement_consent: grant,
      first_source: 'google-ads', utm_source: 'google' });
    expect(saved).toMatchObject({ phone: submission.phone, email: submission.email, message: form.message, source_page: sourcePage });
    expect(validateEnquiry({ ...submission, measurement_is_test: true }).attribution).toEqual({});
    expect(validateEnquiry({ ...submission, measurement_consent_withdrawn_at: at }).attribution).toEqual({});
  });
  it('does not infer consent from marketing opt-in, accept preview matching, or include tracking in the retry identity', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now);
    vi.stubEnv('VERCEL_ENV', 'production');
    const yes = validateEnquiry({ ...form, attribution: allowed });
    expect(yes.attribution.gclid).toBe('test-click');
    const no = validateEnquiry({ ...form, attribution: { gclid: allowed.gclid } });
    expect(no.attribution).toEqual({});
    expect(no.request_fingerprint).toBe(yes.request_fingerprint);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(validateEnquiry({ ...form, attribution: allowed }).attribution).toEqual({});
  });
  it('withdraws on a denied retry without adding or re-attributing a record', async () => {
    const saved = { ...validateEnquiry(form), id: 'example', attribution: validatedEnquiryAttribution(allowed, now) };
    const update = vi.fn(patch => { Object.assign(saved, patch); return query; });
    const query = { update, select: () => query, eq: () => query, maybeSingle: () => ({ data: saved }) };
    const db = { from: () => query };
    const alternative = { ...saved, attribution: { ...saved.attribution, gclid: 'later' } };
    expect((await saveEnquiry(db, alternative)).row.attribution.gclid).toBe('test-click');
    const replay = await saveEnquiry(db, validateEnquiry(form));
    expect(replay.replayed).toBe(true);
    expect(replay.row.attribution).toEqual({});
    expect(update).toHaveBeenCalledWith({ attribution: {} });
    const later = await saveEnquiry(db, alternative);
    expect(later.row.attribution).toEqual({});
    expect(update).toHaveBeenCalledTimes(1);
  });
});
