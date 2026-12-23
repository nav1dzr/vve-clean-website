import { hasAdvertisingConsent } from './attribution';
import { canUseGoogleTags } from './privatePage';
import { getMeasurementConsent } from './consent';
// Safe gtag event helper — no-ops silently if gtag is not loaded yet.
// Google Consent Mode v2 (configured in index.html and src/lib/consent.ts)
// controls storage and signal processing. In denied mode Google may still
// receive cookieless signals; private booking pages send no events here.
//
// Event map (for GTM/Google Ads configuration):
//
// | Event                   | Trigger                                    | Component              | Key params                     |
// |-------------------------|--------------------------------------------|------------------------|--------------------------------|
// | phone_contact           | User clicks a tel: link                    | Hero, Contact, Navbar  | location (string)              |
// | whatsapp_contact        | User clicks a WhatsApp link                | Hero, Contact, CTAs    | location (string)              |
// | booking_initiated       | User clicks "Book Now" in calculator       | QuoteCalculator        | service_type (string)          |
// | booking_request_started | First edit, choice or completed-draft send | BookingPage            | service_type                   |
// | booking_validation_failed | Submit blocked by form or arrival window | BookingPage            | service_type, reason           |
// | booking_request_response_received | Browser receives saved response   | BookingPage            | service_type, opaque UUID      |
// | contact_form_submitted  | Contact form POST succeeds                 | Contact                | —                              |
//
// Existing Google Ads labels are retained. Account-side goal/bidding settings
// must be reviewed separately; source code cannot establish their current state.
// The canonical booking_request_submitted conversion is created once by the
// durable server outbox. This browser-only response event is diagnostic and is
// neither a paid deposit nor a confirmed appointment.

const SECONDARY_ADS_CONVERSIONS = {
  bookingInitiated: 'AW-18214693277/cmLZCIm-6eEcEJ3TuO1D',
  whatsappContact: 'AW-18214693277/zzetCIy-6eEcEJ3TuO1D',
  contactFormSubmitted: 'AW-18214693277/XA4UCI--6eEcEJ3TuO1D',
} as const;

type GtagEventParams = Record<string, string | number | boolean | undefined>;

function readTag() {
  if (!canUseGoogleTags()) return;
  try {
    const tag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    return typeof tag === 'function' ? tag : undefined;
  } catch { return undefined; }
}

function safeGtag(event: string, params?: GtagEventParams): void {
  const gtagFn = readTag();
  if (typeof gtagFn !== 'function') return;
  const consent = getMeasurementConsent();
  const isAds = event === 'conversion';
  if (isAds ? !consent?.advertising : !consent?.analytics) return;
  const id = import.meta.env.VITE_GA4_MEASUREMENT_ID;
  const destination = !isAds && /^G-[A-Z0-9]+$/.test(id || '') ? { ...params, send_to: id } : params;
  try { gtagFn('event', event, destination); } catch { /* Measurement cannot turn a saved enquiry into a failed form. */ }
}

function safeAdsConversion(sendTo: string, params?: GtagEventParams): void {
  safeGtag('conversion', { send_to: sendTo, ...params });
}

export function trackPhoneClick(location: string): void {
  safeGtag('phone_contact', { event_category: 'engagement', event_label: location });
}

export function trackWhatsAppClick(location: string): void {
  safeGtag('whatsapp_contact', { event_category: 'engagement', event_label: location });
  safeAdsConversion(SECONDARY_ADS_CONVERSIONS.whatsappContact, { event_label: location });
}

// Values restored from browser storage are untrusted, even when a request succeeds.
function safeService(label: string): string {
  return QUOTE_SERVICES.find(code => code === label) ??
    (['Window cleaning', 'Carpet cleaning'].includes(label) ? label : 'other');
}

export function trackBookingInitiated(serviceType: string): void {
  safeGtag('booking_initiated', { event_category: 'funnel', event_label: safeService(serviceType) });
  safeAdsConversion(SECONDARY_ADS_CONVERSIONS.bookingInitiated, { event_label: safeService(serviceType) });
}

export function trackBookingRequestSubmitted(serviceType: string, requestId?: string): void {
  if (!readTag() || !requestId || !UUID.test(requestId)) return;
  if (!once('request', requestId)) return;
  safeGtag('booking_request_response_received', { event_category: 'diagnostic', event_label: safeService(serviceType), transaction_id: requestId });
  // No direct Ads label: Google Ads receives booking_request_submitted from
  // the committed server record, so this acknowledgement cannot count it twice.
}

export function trackContactFormSubmitted(enquiryId?: string): void {
  if (!readTag() || (enquiryId !== undefined && !UUID.test(enquiryId))) return;
  if (enquiryId && !once('enquiry', enquiryId)) return;
  safeGtag('contact_form_submitted', { event_category: 'engagement' });
  safeAdsConversion(SECONDARY_ADS_CONVERSIONS.contactFormSubmitted, enquiryId ? { transaction_id: enquiryId } : undefined);
}

// UUIDs only: customer names, email, postcode references and private tokens
// must never become event parameters. Session storage prevents replay double counts.
const measured = new Set<string>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function once(kind: string, id: string): boolean {
  if (!UUID.test(id)) return false;
  const memoryKey = `${kind}_${id}`; if (measured.has(memoryKey)) return false; measured.add(memoryKey);
  if (!hasAdvertisingConsent()) return true;
  try { const key = `vve_measured_${kind}_${id}`; if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, '1'); } catch { /* Measurement remains best effort. */ }
  return true;
}
export function trackFunnelStep(step: 'form_error', service: string): void {
  safeGtag(step, { event_category: 'funnel', event_label: service === 'contact' ? service : safeService(service) });
}
export function trackEmailClick(location: string): void { safeGtag('email_click', { event_category: 'engagement', event_label: location }); }

let ga4Started = false;
export function initialiseOptionalAnalytics(): void {
  if (!canUseGoogleTags()) return;
  const id = import.meta.env.VITE_GA4_MEASUREMENT_ID;
  if (!/^G-[A-Z0-9]+$/.test(id || '')) return;
  const enabled = getMeasurementConsent()?.analytics === true;
  // The GA4 stream already measures History API changes. No router listener,
  // and no second config on StrictMode replay or after re-enabling analytics.
  (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = !enabled;
  if (!enabled || ga4Started) return;
  const gtag = readTag();
  if (typeof gtag !== 'function') return;
  try { gtag('config', id, { send_page_view: true }); ga4Started = true; } catch { /* Analytics is optional. */ }
}

// Quote diagnostics stay separate from Ads conversions and paid revenue.
const QUOTE_SERVICES = ['carpet_upholstery', 'move_in', 'end_of_tenancy', 'after_builders', 'window', 'gutter', 'office'] as const;
export type QuoteAnalyticsService = typeof QUOTE_SERVICES[number];

// Keep booking diagnostics off Ads destinations. Never forward a stored quote
// label, form value, free text or server error to the tag.
export function trackBookingFormDiagnostic(step: 'start' | 'invalid_fields' | 'arrival_window', service: unknown): void {
  try {
    const id = import.meta.env.VITE_GA4_MEASUREMENT_ID;
    if (!canUseGoogleTags() || !/^G-[A-Z0-9]+$/.test(id || '') || !getMeasurementConsent()?.analytics) return;
    const serviceType = QUOTE_SERVICES.find(code => code === service) ?? 'other';
    const params = { send_to: id, event_category: 'funnel', service_type: serviceType };
    if (step === 'start') safeGtag('booking_request_started', params);
    else if (step === 'invalid_fields' || step === 'arrival_window') {
      safeGtag('booking_validation_failed', { ...params, reason: step });
    }
  } catch { /* A blocked tag must never block typing, validation or submission. */ }
}

export function trackQuoteCalculated(service: QuoteAnalyticsService, amountPence: number): void {
  if (!QUOTE_SERVICES.includes(service) || !Number.isSafeInteger(amountPence) || amountPence <= 0) return;
  safeGtag('quote_calculated', {
    event_category: 'funnel', service_type: service,
    quoted_total: amountPence / 100, currency: 'GBP',
  });
}

export function trackQuoteStarted(service: QuoteAnalyticsService): void {
  if (!QUOTE_SERVICES.includes(service)) return;
  safeGtag('quote_started', { event_category: 'funnel', service_type: service });
}

export function trackQuoteStepCompleted(service: QuoteAnalyticsService, step: number): void {
  if (!QUOTE_SERVICES.includes(service) || !Number.isInteger(step) ||
      step < 1 || step > (service === 'end_of_tenancy' ? 4 : 1)) return;
  safeGtag('step_completed', {
    event_category: 'funnel', service_type: service, quote_step: step,
  });
}
