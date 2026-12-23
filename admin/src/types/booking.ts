// Mirrors the JSON shapes returned by admin/api/_lib/bookingFields.js
// (toCard/toDetail) — kept in one place so every page/component agrees on
// what a "booking card" and "booking detail" look like.

export interface BookingCard {
  id: string;
  bookingRef: string | null;
  fullName: string | null;
  phone: string | null;
  postcode: string | null;
  service: string | null;
  preferredDate: string | null;
  preferredTime: string | null;
  serviceDate: string | null;
  status: string | null;
  paymentStatus: string | null;
  balanceStatus: string | null;
  totalPrice: number | null;
  awaitingAvailabilityReview?: boolean;
  isFreeRequest?: boolean;
  isTest?: boolean;
  journeyState?: string;
  paymentPlan?: 'after_clean' | 'deposit_after_agreement';
  createdAt: string;
  // True when this is a still-pending_payment row with a same-phone paid
  // sibling created within 24h of it — almost certainly an abandoned
  // checkout attempt superseded by a successful re-booking (see
  // markSupersededPendingBookings in admin/api/bookings/index.js). Never
  // deleted, purely a display hint; absent/false for anything else.
  superseded?: boolean;
  // Notification-delivery flags copied from the booking row. `null` means the
  // row predates the notification columns, or was written by a path that does
  // not set them — an unknown, not a known failure.
  emailCustomerSent?: boolean | null;
  emailBusinessSent?: boolean | null;
  // True when the booking is paid but at least one confirmation email is
  // explicitly recorded as not sent. Derived server-side by
  // hasFailedNotification() so the list badge and the `notifications=failed`
  // filter can never disagree.
  notificationFailed?: boolean;
}

export interface InternalNote {
  id: string;
  note: string;
  createdAt: string;
  author: {
    id: string | null;
    displayName: string;
  };
}

export interface NotesResponse {
  notes: InternalNote[];
}

export interface StatusUpdateResponse {
  id: string;
  status: string;
  updatedAt: string;
}

export interface BalanceUpdateResponse {
  id: string;
  balanceStatus: string;
  balancePaidAt: string | null;
  balancePaymentMethod: string | null;
  updatedAt: string;
}

export interface BookingDetail {
  id: string;
  bookingRef: string | null;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  postcode: string | null;
  service: string | null;
  quoteConfig: Record<string, unknown> | null;
  linkedContactNames?: Record<string, string>;
  savedCustomerId?: string;
  isTest?: boolean;
  preferredDate: string | null;
  preferredTime: string | null;
  serviceDate: string | null;
  notes: string | null;
  totalPrice: number | null;
  depositAmount: number | null;
  balance: number | null;
  paymentStatus: string | null;
  awaitingAvailabilityReview?: boolean;
  journeyState?: string;
  paymentPlan?: 'after_clean' | 'deposit_after_agreement';
  balanceStatus: string | null;
  balancePaidAt: string | null;
  balancePaymentMethod: string | null;
  status: string | null;
  stripe: {
    sessionId: string | null;
    paymentIntentId: string | null;
  };
  attribution: {
    offerCode: string | null;
    discountPercent: number | null;
    standardTotal: number | null;
    discountAmount: number | null;
    finalTotalAfterDiscount: number | null;
    firstSource: string | null;
    lastSource: string | null;
    landingPage: string | null;
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    utmContent: string | null;
    gclid: string | null;
  };
  measurement: {
    advertisingConsent: boolean;
    consentWithdrawnAt: string | null;
  };
  notifications: {
    emailCustomerSent: boolean | null;
    emailBusinessSent: boolean | null;
    telegramSent: boolean | null;
    sheetsSent: boolean | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  today: { count: number; bookings: BookingCard[] };
  upcoming: { count: number; bookings: BookingCard[] };
  recent: { count: number; bookings: BookingCard[] };
  depositsPaid: { count: number };
  outstandingBalances: { count: number; dataAvailable: boolean };
  unscheduledCount: number;
}

export interface SearchResponse {
  results: BookingCard[];
}

export interface BookingListResponse {
  results: BookingCard[];
  page: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
}

export const BOOKING_STATUS_VALUES = [
  'new', 'confirmed', 'scheduled', 'in_progress',
  'completed', 'rescheduled', 'cancelled', 'no_show',
] as const;

export const PAYMENT_STATUS_VALUES = ['pending_payment', 'paid'] as const;

export const BALANCE_STATUS_VALUES = ['not_due', 'outstanding', 'paid', 'waived'] as const;

export const BALANCE_PAYMENT_METHOD_VALUES = ['card', 'bank_transfer', 'cash', 'stripe', 'other'] as const;

export const SORT_VALUES = ['newest', 'oldest', 'service_date', 'highest_value'] as const;
export type SortValue = (typeof SORT_VALUES)[number];
