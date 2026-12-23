// Keep in sync with src/lib/consentVersion.ts. An old or partial grant cannot
// be upgraded on the server. This is separate from email marketing permission.
const ADVERTISING_CONSENT_VERSION = '2026-07-14';
const BROWSER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CLICK_KEYS = ['gclid', 'gbraid', 'wbraid'];
const CAMPAIGN_KEYS = ['first_source', 'last_source', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

function validTimestamp(value, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms <= now + 60000 && new Date(ms).toISOString() === value;
}

// Comparing against form values is only a rejection check. Never copy those
// values into attribution, including their punctuation-free equivalents.
function compact(value) {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
}

function looksPersonal(value, contactValues) {
  const token = compact(value);
  return contactValues.has(token)
    || /^(?:44|0)\d{9,12}$/.test(token)
    || /^[a-z]{1,2}\d[a-z\d]?\d[a-z]{2}$/.test(token)
    || /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
}

// Never store a query string, email address, booking token or other free text
// in a source path. The marketing site uses public slugs, not dynamic job IDs.
export function publicEnquiryPath(value) {
  const path = typeof value === 'string' ? value.split(/[?#]/, 1)[0] : '';
  return /^\/(?:(?:blog\/)?[a-z][a-z0-9-]{0,97}\/?)?$/.test(path)
    && !/\/(?:manage-booking|booking-management|manage|admin|confirmation|booking-confirmation|payment|invoice)(?:\/|$)/i.test(path)
    && !/\d{7,}|[a-f0-9]{8}-[a-f0-9]{4}-/i.test(path) ? path : '';
}

export function validatedEnquiryAttribution(input, now = Date.now(), contact = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const proof = input.measurement_consent;
  if (proof?.advertising !== true || proof.version !== ADVERTISING_CONSENT_VERSION
    || proof.withdrawn_at != null || input.measurement_consent_withdrawn_at != null
    || (input.measurement_is_test != null && input.measurement_is_test !== false)
    || !validTimestamp(proof.recorded_at, now) || !validTimestamp(input.first_touch_at, now)
    || now - Date.parse(input.first_touch_at) >= BROWSER_RETENTION_MS) return {};

  const result = {
    schema_version: 1, first_touch_at: input.first_touch_at,
    measurement_consent: { advertising: true, version: proof.version, recorded_at: proof.recorded_at },
  };
  const denied = new Set([contact.full_name, contact.phone, contact.email, contact.email?.split('@')[0], contact.message]
    .map(compact).filter(value => value.length >= 4));
  const safeToken = value => typeof value === 'string' && /^[a-zA-Z0-9._~-]{1,200}$/.test(value)
    && !looksPersonal(value, denied);
  const path = publicEnquiryPath(input.landing_page);
  if (path && !looksPersonal(path.replace(/^\/blog\//, ''), denied)) result.landing_page = path;
  for (const key of CAMPAIGN_KEYS) {
    const value = input[key];
    if (safeToken(value)) result[key] = value;
  }
  // Reject ambiguous click attribution and never repair a malformed ID by
  // stripping characters or truncating it to fit.
  const clicks = CLICK_KEYS.filter(key => input[key] != null && input[key] !== '');
  if (clicks.length === 1) {
    const key = clicks[0];
    const value = input[key];
    if (safeToken(value) && !/^\d+$/.test(value)) result[key] = value;
  }
  return result;
}
