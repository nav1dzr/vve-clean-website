import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { saveConsent, ACCEPT_ALL_CATEGORIES, REJECT_OPTIONAL_CATEGORIES } from './consent';
import { CONSENT_VERSION } from './consentVersion';

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z')); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
async function tab(search = '') {
  vi.resetModules();
  const a = await import('./attribution');
  const { getStoredConsent } = await import('./consent');
  a.rememberEntry(search, '/carpet-cleaning-london');
  a.setConsentRecord(getStoredConsent());
  return a;
}
function accept(a: Awaited<ReturnType<typeof tab>>) { a.setConsentRecord(saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all')); }
it('direct first then paid: preserves analytics, uses latest request click only', async () => {
  const first = await tab(); accept(first);
  const original = first.getAttribution();
  vi.advanceTimersByTime(1000);
  const paid = await tab('?gclid=OFFLINE_SECOND');
  expect(paid.getAttribution()).toMatchObject({ first_source: 'direct', first_touch_at: original.first_touch_at, gclid: null });
  expect(paid.getBookingAttribution()).toMatchObject({ gclid: 'OFFLINE_SECOND', gbraid: null, wbraid: null });
});
it('successive paid visits replace ID types without stale priority; old tab cannot overwrite', async () => {
  const old = await tab('?gclid=OFFLINE_FIRST'); accept(old);
  vi.advanceTimersByTime(1000);
  const newer = await tab('?gbraid=OFFLINE_SECOND');
  expect(newer.getBookingAttribution()).toMatchObject({ gclid: null, gbraid: 'OFFLINE_SECOND', wbraid: null });
  old.rememberEntry(); old.setConsentRecord(saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all'));
  // New consent proof invalidates previously captured matching rather than reviving old IDs.
  expect(old.getBookingAttribution().gclid).toBeNull();
});
it.each(['', '?gclid=bad%20id', '?gclid=' + 'a'.repeat(201)])('does not persist invalid or absent matching %s', async search => {
  const a = await tab(search); accept(a); expect(a.getBookingAttribution().gclid).toBeNull();
});
it('never persists an ignored click; analytics-only and rejection stay denied', async () => {
  const a = await tab('?gclid=OFFLINE_ONLY');
  expect(localStorage.getItem('vve_request_click')).toBeNull();
  a.setConsentRecord(saveConsent({ analytics: true, advertising: false }, 'custom'));
  expect(a.getBookingAttribution()).toMatchObject({ gclid: null, measurement_consent: { advertising: false } });
});
it('withdrawal and reconsent never resurrect the captured URL', async () => {
  const a = await tab('?gclid=OFFLINE_ONLY&utm_campaign=old'); accept(a);
  a.setConsentRecord(saveConsent(REJECT_OPTIONAL_CATEGORIES, 'rejected_optional'));
  vi.advanceTimersByTime(1000); accept(a);
  expect(a.getBookingAttribution().gclid).toBeNull();
  expect(a.getBookingAttribution('enquiry')).toMatchObject({ gclid: null, utm_campaign: null, first_touch_at: null });
  expect(localStorage.getItem('vve_gclid')).toBeNull();
});
it.each(['?gclid=ONE&gbraid=TWO', '?gclid=ONE&gclid=TWO', '?gclid=ONE&wbraid=bad%20click'])(
  'does not pick between conflicting IDs for enquiries or change booking priority %s', async search => {
    const a = await tab(search); accept(a);
    expect(a.getBookingAttribution().gclid).toBe('ONE');
    expect(a.getBookingAttribution('enquiry')).toMatchObject({ gclid: null, gbraid: null, wbraid: null });
    vi.advanceTimersByTime(1000);
    const reload = await tab();
    expect(reload.getBookingAttribution('enquiry').gclid).toBeNull();
  });
it.each(['gclid', 'wbraid', 'gbraid'] as const)('keeps one eligible %s until the 30-day boundary', async key => {
  const a = await tab('?' + key + '=SINGLE'); accept(a);
  vi.advanceTimersByTime(30 * 86400000 - 1);
  expect(a.getBookingAttribution('enquiry')[key]).toBe('SINGLE');
  vi.advanceTimersByTime(1);
  expect(a.getBookingAttribution('enquiry')[key]).toBeNull();
  expect(localStorage.getItem('vve_request_click')).toBeNull();
});
it.each(['null', 'invalid', JSON.stringify({version: CONSENT_VERSION, advertising: true, analytics: true})])('rechecks external invalidation before storage event delivery: %s', async raw => {
  const a = await tab('?gclid=OFFLINE_ONLY'); accept(a);
  localStorage.setItem('vve_consent', raw);
  expect(a.getBookingAttribution()).toMatchObject({ gclid: null, measurement_consent: {advertising: false, version: null, recorded_at: null} });
});
it('plain reload retains matching without refreshing its expiry', async () => {
  const a = await tab('?wbraid=OFFLINE_ONLY'); accept(a);
  const before = localStorage.getItem('vve_request_click');
  vi.advanceTimersByTime(1000); const reload = await tab();
  expect(reload.getBookingAttribution().wbraid).toBe('OFFLINE_ONLY');
  expect(localStorage.getItem('vve_request_click')).toBe(before);
  vi.advanceTimersByTime(31 * 86400000);
  expect(reload.getBookingAttribution().wbraid).toBeNull();
});
it('blocked storage returns no identifiers and does not block explicit consent', async () => {
  const a = await tab('?gclid=OFFLINE_ONLY');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
  accept(a); expect(a.getBookingAttribution().gclid).toBeNull();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('blocked'); });
  expect(a.getBookingAttribution().measurement_consent.advertising).toBe(true);
});
const html = readFileSync('index.html', 'utf8');
const bootstrap = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('var storedConsent'))!;
function boot(timestamp: unknown) {
  const calls: unknown[][] = [];
  const dataLayer = { push: (v: unknown[]) => calls.push(Array.from(v)) };
  const location = { hostname: 'www.vveclean.co.uk', pathname: '/' };
  runInNewContext(bootstrap, { window: { dataLayer, location }, dataLayer, location,
    localStorage: { getItem: () => JSON.stringify({ version: CONSENT_VERSION, analytics: true, advertising: true, timestamp }) }, Date });
  return calls;
}
it.each([undefined, '', 'bad', '2999-01-01T00:00:00.000Z', '2026-12-16', '+012026-12-16T00:00:00.000Z'])('bootstrap never grants malformed timestamp %s', timestamp => {
  const calls = boot(timestamp);
  expect(calls[0]).toMatchObject(['consent', 'default', {ad_storage: 'denied'}]);
  expect(calls.some(c => c[0] === 'consent' && c[1] === 'update' && (c[2] as {ad_storage: string}).ad_storage === 'granted')).toBe(false);
});
it('bootstrap positive control grants a valid remembered choice', () => {
  expect(boot(new Date().toISOString())).toContainEqual(['consent', 'update', {ad_storage:'granted', ad_user_data:'granted', ad_personalization:'granted', analytics_storage:'granted'}]);
});
it('continuous save keeps newer tab click and original expiry', async () => {
  const a = await tab('?gclid=OFFLINE_OLD'); accept(a);
  vi.advanceTimersByTime(1000); const b = await tab('?gbraid=OFFLINE_NEW');
  const prior = JSON.parse(localStorage.getItem('vve_consent')!);
  const at = JSON.parse(localStorage.getItem('vve_request_click')!).at;
  vi.advanceTimersByTime(1000);
  a.setConsentRecord(saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all'), prior);
  expect(a.getBookingAttribution().gbraid).toBe('OFFLINE_NEW');
  expect(b.getBookingAttribution().gbraid).toBe('OFFLINE_NEW');
  expect(JSON.parse(localStorage.getItem('vve_request_click')!).at).toBe(at);
});
