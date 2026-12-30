// Whitelists and safe field projections shared by every Phase 2 booking API
// route. Centralising these means "validate and whitelist every filter and
// sort value" (ADMIN_CRM_PLAN.md Phase 2 spec) only has to be got right once.
//
// IMPORTANT: every SELECT list here is an explicit column allowlist, never
// `select('*')` — this is what guarantees confirmation_token (and any future
// sensitive column someone adds to `bookings`) can never leak through a
// Phase 2 API response even by accident.

import { isStaffBooking } from './staffBooking.js';
import { isValidUuid } from './normalise.js';
import { publicQuoteConfig } from '../../../shared/publicQuoteConfig.js';

export const BOOKING_STATUS_VALUES = [
  'new', 'confirmed', 'scheduled', 'in_progress',
  'completed', 'rescheduled', 'cancelled', 'no_show',
];

// The live system only ever writes these two values (api/create-checkout-
// session.js and api/stripe-webhook.js) — not an exhaustive theoretical
// enum, but the actual set of values that exist in this database.
export const PAYMENT_STATUS_VALUES = ['pending_payment', 'paid'];

export const BALANCE_STATUS_VALUES = ['not_due', 'outstanding', 'paid', 'waived'];

export const BALANCE_PAYMENT_METHOD_VALUES = ['card', 'bank_transfer', 'cash', 'stripe', 'other'];

export const SORT_VALUES = ['newest', 'oldest', 'service_date', 'highest_value'];

// Notification-delivery filter on the booking list. Currently only surfaces
// failures; kept as a whitelist so a future 'pending'/'sent' value validates
// the same way every other filter does.
export const NOTIFICATION_FILTER_VALUES = ['failed'];

// New manual bookings opt into the agreement/payment workflow at creation,
// before a booking_journeys row exists. Older records without this explicit
// saved choice keep their original internal-status controls.
export function hasExplicitManualWorkflow(row) {
  return isStaffBooking(row)
    && ['after_clean', 'deposit_after_agreement'].includes(row?.quote_config?.manualPaymentPlan);
}

// Card projection — used by dashboard-summary, search, and the booking list.
// Deliberately excludes address/notes/Stripe IDs/attribution/tokens; those
// are detail-only fields (§19).
// The two `email_*_sent` booleans are the exception to "detail-only": a paid
// booking whose confirmation never sent is something staff must be able to
// spot from the list, not only after opening the record (BACKEND_AUDIT
// finding 6). They carry no customer data — they are delivery flags.
export const CARD_SELECT = [
  'id', 'booking_ref', 'full_name', 'phone', 'postcode', 'service',
  'preferred_date', 'preferred_time', 'service_date',
  'status', 'payment_status', 'balance_status', 'total_price', 'deposit_amount', 'created_at',
  'email_customer_sent', 'email_business_sent',
].join(', ');

// Detail projection — every field ADMIN_CRM_PLAN.md §19 calls for, and
// nothing else. confirmation_token is intentionally absent from this list.
export const DETAIL_SELECT = [
  'id', 'booking_ref', 'full_name', 'phone', 'email', 'address', 'postcode',
  'service', 'quote_config', 'preferred_date', 'preferred_time', 'service_date',
  'notes', 'total_price', 'deposit_amount',
  'payment_status', 'balance_status', 'balance_paid_at', 'balance_payment_method',
  'status',
  'stripe_session_id', 'stripe_payment_intent_id',
  'offer_code', 'discount_percent', 'standard_total', 'discount_amount', 'final_total_after_discount',
  'first_source', 'last_source', 'landing_page', 'request_key',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'gclid',
  'measurement_advertising_consent', 'measurement_consent_withdrawn_at', 'measurement_is_test',
  'email_customer_sent', 'email_business_sent', 'telegram_sent', 'sheets_sent',
  'created_at', 'updated_at',
].join(', ');

/**
 * True when a booking has been paid for but at least one confirmation email
 * did not send.
 *
 * Only `false` counts as a failure. `null` means the row predates the
 * notification columns (added in 20260712000000_add_security_columns.sql) or
 * was written by a path that does not set them — an unknown, not a known
 * failure, and staff should not be sent chasing it.
 *
 * Unpaid rows are excluded because `pending_payment` rows are created before
 * any email is attempted, so their flags are legitimately false.
 */
export function hasFailedNotification(row) {
  if (row.payment_status !== 'paid' && !(row.payment_status === 'pending_payment' && row.deposit_amount === 0)) return false;
  return row.email_customer_sent === false || row.email_business_sent === false;
}

export function toCard(row) {
  const awaitingAvailabilityReview = row.payment_status === 'pending_payment' && row.deposit_amount === 0 && ['new', null, undefined].includes(row.status) && !['paid','waived'].includes(row.balance_status);
  return {
    id: row.id,
    bookingRef: row.booking_ref,
    fullName: row.full_name,
    phone: row.phone,
    postcode: row.postcode,
    service: row.service,
    preferredDate: row.preferred_date,
    preferredTime: row.preferred_time,
    serviceDate: row.service_date,
    status: row.status,
    paymentStatus: row.payment_status,
    balanceStatus: row.balance_status,
    totalPrice: row.total_price,
    awaitingAvailabilityReview,
    isFreeRequest: row.payment_status === 'pending_payment' && row.deposit_amount === 0,
    createdAt: row.created_at,
    emailCustomerSent: row.email_customer_sent ?? null,
    emailBusinessSent: row.email_business_sent ?? null,
    notificationFailed: hasFailedNotification(row),
  };
}

// Internal-notes projection. Never exposes anything beyond note text,
// timestamp, and the author's id/display name — internal_notes has no other
// columns, but this keeps the shape explicit and stable regardless.
export function toNote(row) {
  return {
    id: row.id,
    note: row.note,
    createdAt: row.created_at,
    author: {
      id: row.author?.id ?? null,
      displayName: row.author?.display_name ?? 'Unknown',
    },
  };
}

export function toDetail(row) {
  const staff = isStaffBooking(row);
  const hasBalanceInputs = row.total_price != null && row.deposit_amount != null;
  const awaitingAvailabilityReview = row.payment_status === 'pending_payment' && row.deposit_amount === 0 && ['new', null, undefined].includes(row.status) && !['paid','waived'].includes(row.balance_status);

  return {
    id: row.id,
    bookingRef: row.booking_ref,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    address: row.address,
    postcode: row.postcode,
    service: row.service,
    quoteConfig: staff ? row.quote_config : publicQuoteConfig(row.quote_config),
    ...(staff && isValidUuid(row.quote_config?.manualCustomerId)
      ? { savedCustomerId: row.quote_config.manualCustomerId } : {}),
    ...(row.measurement_is_test === true ? { isTest: true } : {}),
    preferredDate: row.preferred_date,
    preferredTime: row.preferred_time,
    serviceDate: row.service_date,
    notes: row.notes,
    totalPrice: row.total_price,
    depositAmount: row.deposit_amount,
    balance: hasBalanceInputs ? Math.max(0, row.total_price - row.deposit_amount) : null,
    paymentStatus: row.payment_status,
    awaitingAvailabilityReview,
    balanceStatus: row.balance_status,
    balancePaidAt: row.balance_paid_at,
    balancePaymentMethod: row.balance_payment_method,
    status: row.status,
    stripe: {
      sessionId: row.stripe_session_id,
      paymentIntentId: row.stripe_payment_intent_id,
    },
    attribution: {
      offerCode: row.offer_code,
      discountPercent: row.discount_percent,
      standardTotal: row.standard_total,
      discountAmount: row.discount_amount,
      finalTotalAfterDiscount: row.final_total_after_discount,
      firstSource: row.first_source === 'admin_manual' && !staff ? null : row.first_source,
      lastSource: row.last_source,
      landingPage: row.landing_page,
      utmSource: row.utm_source,
      utmMedium: row.utm_medium,
      utmCampaign: row.utm_campaign,
      utmContent: row.utm_content,
      gclid: row.gclid,
    },
    measurement: {
      advertisingConsent: row.measurement_advertising_consent === true,
      consentWithdrawnAt: row.measurement_consent_withdrawn_at ?? null,
    },
    notifications: {
      emailCustomerSent: row.email_customer_sent,
      emailBusinessSent: row.email_business_sent,
      telegramSent: row.telegram_sent,
      sheetsSent: row.sheets_sent,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// The legacy booking row cannot express the provisional offer state. Enrich
// free-request cards from the optional journey table without adding a required
// column to pre-migration SELECT lists. Missing migration keeps old CRM usable.
export function journeyPaymentPlan(journey) {
  const active = journey.state === 'change_pending'
    ? journey.previous_snapshot
    : journey.snapshot || (journey.state === 'draft' ? journey.draft : null);
  return ['after_clean', 'deposit_after_agreement'].includes(active?.paymentPlan) ? active.paymentPlan : undefined;
}

export async function applyJourneyReadState(supabase, cards, { flagUnavailable = false } = {}) {
  const ids=[...new Set(cards.map(c=>c.id))];
  if(!ids.length) return cards;
  const {data,error}=await supabase.from('booking_journeys').select('booking_id,state,snapshot,previous_snapshot,draft').in('booking_id',ids);
  if(error) return flagUnavailable ? cards.map(c => ({ ...c, journeyUnavailable: true })) : cards;
  const journeys=new Map((data||[]).map(j=>[j.booking_id,j]));
  return cards.map(c=>{
    const journey=journeys.get(c.id);
    return journey ? {...c,journeyState:journey.state,paymentPlan:journeyPaymentPlan(journey),awaitingAvailabilityReview:journey.state==='draft',superseded:false} : c;
  });
}
