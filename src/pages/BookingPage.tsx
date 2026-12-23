import { useCookieConsent } from '../context/CookieConsentContext';
import '../styles/work-behind.css';
import PriceTaxNote from '../components/PriceTaxNote';
import { formatQuotePrice as money } from '../lib/formatQuotePrice';
import ServiceDecisionTrust from '../components/ServiceDecisionTrust';
import { clearQuoteBasket } from '../lib/quoteBasket';
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import QuoteCalculator, {
  type BookingSelection,
} from "../components/QuoteCalculator";
import BrandLogo from "../components/BrandLogo";
import type { HomepageQuoteService } from "../components/HomeServiceSelector";
import { getAttribution, getBookingAttribution } from "../lib/attribution";
import AvailabilityCheck from "../components/AvailabilityCheck";
import { getGa4BookingContext } from '../lib/ga4Context';
import { getQuoteOriginHref } from "../lib/quoteOrigin";
import { bookingRouteState, readBookingHandoff, readStoredBookingSelection, storeBookingSelection, markQuoteRestore } from "../lib/bookingHandoff";
import { PRICEBOOK_VERSION } from "../data/pricing";
import { isCongestionChargeFreeDate } from '../../shared/pricingCatalogue.js';
import { formatBookingItemLines } from '../../shared/formatBookingItems.js';
import { ARRIVAL_WINDOW_ERROR, availableBookingWindows, isValidBookingName, isValidBookingEmail, isValidBookingDate, todayLondonIsoDate } from '../../shared/bookingRequestValidation.js';
import { useScheduleClock } from '../hooks/useScheduleClock';
import { clearBookingAcknowledgement, hasBookingAcknowledgement, rememberBookingAcknowledgement } from '../lib/bookingRequestAcknowledgement';
import {
  submissionIdentity,
  clearSubmissionIdentity,
} from "../lib/submissionIdentity";
import {
  trackBookingFormDiagnostic,
  trackBookingRequestSubmitted,
  trackFunnelStep,
} from "../lib/analytics";
import { CARPET_MIN_BOOKING, DISCOUNT_MIN_NOTE } from "../data/carpetPricing";
import {
  PARKING_ESTIMATE_P,
  CONGESTION_CHARGE_P,
} from "../data/pricing";

const requestedScrollBehavior = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

const PARKING_ESTIMATE = PARKING_ESTIMATE_P / 100;
const CONGESTION_CHARGE = CONGESTION_CHARGE_P / 100;

type ParkingAnswer = "" | "yes" | "no" | "not_sure";
type CongestionAnswer = "" | "no" | "yes" | "not_sure";

// ─── Booking-form draft ───────────────────────────────────────────────────────
// Persists contact/scheduling fields across page refreshes. Cleared only after
// the manager-visible request has been saved successfully.

const DRAFT_KEY = "vve_form_draft_v1";
const DRAFT_TTL = 48 * 60 * 60 * 1000; // 48 hours

function saveDraft(form: FormData): void {
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ expires: Date.now() + DRAFT_TTL, form }),
    );
  } catch {
    /* storage unavailable or full — silently ignore */
  }
}

function loadDraft(): FormData | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: { expires?: unknown; form?: unknown } = JSON.parse(raw);
    if (typeof parsed?.expires !== 'number' || !Number.isFinite(parsed.expires) || Date.now() > parsed.expires) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    if (!parsed.form || typeof parsed.form !== 'object' || Array.isArray(parsed.form)) return null;
    const saved = parsed.form as Record<string, unknown>;
    const restored = { ...EMPTY_FORM };
    // Restore only known strings; malformed/old stored values must never reach
    // trim(), controlled inputs, or access-charge calculations.
    for (const key of ['fullName', 'address', 'postcode', 'phone', 'email', 'date', 'time', 'message'] as const) {
      if (key in saved && typeof saved[key] !== 'string') return null;
      restored[key] = typeof saved[key] === 'string' ? saved[key] : '';
    }
    if (saved.parkingAvailable !== undefined && (typeof saved.parkingAvailable !== 'string' || !['', 'yes', 'no', 'not_sure'].includes(saved.parkingAvailable))) return null;
    if (saved.congestionZone !== undefined && (typeof saved.congestionZone !== 'string' || !['', 'yes', 'no', 'not_sure'].includes(saved.congestionZone))) return null;
    restored.parkingAvailable = (saved.parkingAvailable ?? '') as ParkingAnswer;
    restored.congestionZone = (saved.congestionZone ?? '') as CongestionAnswer;
    return restored;
  } catch {
    return null;
  }
}
const BACKEND_URL = "/api/create-booking-request";
const WA_NUMBER = "447845451111";

// ─── Helpers ──────────────────────────────────────────────────────────────────


function validPhone(v: string) {
  return v.replace(/\D/g, "").length >= 10;
}
function validPostcode(v: string) {
  return /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(v.trim());
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const BOOKING_WA =
  "https://wa.me/447845451111?text=Hi%20VVE%20Clean%2C%20I%27d%20like%20help%20with%20my%20booking.";

function BookingHeader({ isLeaflet = false, selection = null, whatsappHref = BOOKING_WA }: {
  isLeaflet?: boolean;
  selection?: BookingSelection | null;
  whatsappHref?: string;
}) {
  // Where the quote was actually built — the Carpet page, the Sofa page, the
  // homepage, /leaflet, or a service page. Falls back to the previous
  // hard-coded destination when nothing was recorded.
  const { openSettings } = useCookieConsent();
  const location = useLocation();
  const backHref = getQuoteOriginHref(isLeaflet, readBookingHandoff(location.state)?.quoteOrigin);
  return (
    <>
    <header
      className="wb-booking-head sticky top-0 z-50 border-b border-black/[0.08]"
      style={{
        background: "rgba(249,249,245,0.96)",
        backdropFilter: "blur(10px)",
      }}
    >
      <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
        {/* Keep checkout branding in sync with the shared site wordmark. */}
        <a
          href="/"
          aria-label="VVE Clean home"
          className="flex flex-shrink-0 items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-royal-600"
        >
          <BrandLogo compact className="w-[72px] sm:w-[82px]" />

          <span
            aria-hidden="true"
            className="mx-2 hidden h-8 w-px bg-slate-300 sm:block"
          />

          <span className="hidden max-w-[72px] text-[8px] font-bold uppercase leading-[1.35] tracking-[0.08em] text-navy-700 sm:block">
            Cleaning &amp; Property Services
          </span>
        </a>

        {/* Right controls */}
        <div className="flex items-center gap-1.5">
          {/* Back to quote.
              Previously `hidden sm:flex`, which left phone users with no way
              back: browser-back does not set the restore flag, so it returned
              them to an empty calculator. Now shown at every width, with the
              label shortened below sm so the header row still fits. */}
          <Link
            to={backHref}
            state={selection ? bookingRouteState(selection, backHref.split('#')[0], true) : undefined}
            onClick={markQuoteRestore}
            aria-label="Back to quote"
            className="flex min-h-[44px] items-center gap-1 rounded-full border border-[#E3E7EE] px-2.5 py-2 text-xs font-semibold text-navy-800 transition-colors hover:border-navy-300 sm:px-3 sm:text-sm whitespace-nowrap"
          >
            <span aria-hidden="true">←</span>
            <span className="hidden sm:inline">Back to quote</span>
            <span className="sm:hidden">Quote</span>
          </Link>

          {/* Need help */}
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors btn-whatsapp sm:text-sm"
            aria-label="Need help? Chat on WhatsApp"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-3.5 h-3.5 flex-shrink-0"
              aria-hidden="true"
            >
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
            </svg>
            <span>Need help?</span>
          </a>

          {/* Nav dropdown */}
          <details className="relative">
            <summary
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E3E7EE] text-navy-700 cursor-pointer hover:border-navy-300 transition-colors list-none"
              aria-label="Site navigation menu"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </summary>
            <div className="absolute right-0 top-full mt-1.5 bg-white border border-[#E3E7EE] rounded-xl shadow-lg py-2 min-w-[150px] z-50">
              <a
                href="/"
                className="flex min-h-[44px] items-center px-4 py-2.5 text-sm text-navy-800 hover:bg-slate-50 transition-colors"
              >
                Home
              </a>
              <a
                href="/#services"
                className="flex min-h-[44px] items-center px-4 py-2.5 text-sm text-navy-800 hover:bg-slate-50 transition-colors"
              >
                Services
              </a>
              <a
                href="/pricing"
                className="flex min-h-[44px] items-center px-4 py-2.5 text-sm text-navy-800 hover:bg-slate-50 transition-colors"
              >
                Pricing
              </a>
            </div>
          </details>
        </div>
      </div>
    </header>
    <div className="max-w-5xl mx-auto px-4 py-1"><button type="button" onClick={openSettings} className="min-h-[44px] px-2 text-xs underline rounded focus-visible:outline focus-visible:outline-2">Cookie settings</button></div>
    </>
  );
}

// Two-phase progress indicator — step 1 is the quote/service selector,
// step 2 is the details and preferred-time request. Rendered in both
// phases so visitors always know where they are and what comes next.
function StepIndicator({ current }: { current: 1 | 2 }) {
  const steps: Array<{ n: 1 | 2; label: string }> = [
    { n: 1, label: "Service & price" },
    { n: 2, label: "Details & preferred time" },
  ];
  return (
    <ol
      aria-label="Booking progress"
      className="max-w-5xl mx-auto px-4 pt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs sm:text-sm"
    >
      {steps.map((step, i) => {
        const active = step.n === current;
        const done = step.n < current;
        return (
          <li
            key={step.n}
            className="flex items-center gap-2 min-w-0"
            aria-current={active ? "step" : undefined}
          >
            {i > 0 && (
              <span
                className="w-6 sm:w-10 h-px bg-silver-300 flex-shrink-0"
                aria-hidden="true"
              />
            )}
            <span
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full font-semibold sm:whitespace-nowrap ${
                active
                  ? "bg-navy-900 text-white"
                  : done
                    ? "bg-green-100 text-green-800"
                    : "bg-silver-100 text-silver-500"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center flex-shrink-0 ${
                  active
                    ? "bg-white text-navy-900"
                    : done
                      ? "bg-green-600 text-white"
                      : "bg-silver-300 text-white"
                }`}
                aria-hidden="true"
              >
                {done ? "✓" : step.n}
              </span>
              <span className="leading-tight">
                <span className="sr-only">{`Step ${step.n} of 2${active ? ", current" : done ? ", completed" : ""}: `}</span>
                {step.label}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ServiceCard({
  selection,
  cleaningLines,
  onChangeService,
}: {
  selection: BookingSelection;
  cleaningLines: string[];
  onChangeService: () => void;
}) {
  const hasOffer = !!selection.offerCode && (selection.discountAmount ?? 0) > 0;
  const isLeaflet = selection.offerCode === "LEAFLET20";

  return (
    <div className="bg-white border border-[#E3E7EE] rounded-2xl shadow-sm overflow-hidden mb-5">
      <div className="flex items-center justify-between px-5 py-4 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: "#EDFCF2" }}
          >
            <CheckCircle2 size={18} style={{ color: "#22C55E" }} />
          </div>
          <div className="min-w-0">
            <div
              className="text-[9px] font-bold tracking-widest uppercase mb-0.5"
              style={{ color: "#adb5bd" }}
            >
              Selected service
            </div>
            <div className="text-navy-900 font-bold text-sm leading-tight break-words">
              {selection.serviceName}
            </div>
            {hasOffer && selection.standardPrice ? (
              <div className="flex items-center gap-2 mt-0.5">
                <span className="line-through text-silver-400 text-sm">
                  {money(selection.standardPrice)}
                </span>
                <span
                  className="font-bold"
                  style={{ color: "#15803d", fontSize: "1.1rem" }}
                >
                  {money(selection.price)}
                </span>
              </div>
            ) : (
              <div
                className="font-bold mt-0.5"
                style={{ color: "#0369a1", fontSize: "1.1rem" }}
              >
                {money(selection.price)}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onChangeService}
          className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border border-[#0369a1] transition-colors hover:bg-[#f0f9ff]"
          style={{ color: "#0369a1" }}
        >
          Change service
        </button>
      </div>

      <PriceTaxNote className="px-5 pb-4" />
      {/* Offer breakdown — only rendered when the discount genuinely reduced
          the final price (QuoteCalculator omits offerCode/discountAmount
          entirely when the £85 minimum booking charge overrode it) */}
      {hasOffer && (
        <div
          className="px-5 py-3 border-t border-[#E3E7EE] space-y-1"
          style={{ background: "#f0fdf4" }}
        >
          <div className="flex justify-between text-xs text-silver-600">
            <span>Service subtotal</span>
            <span className="line-through">
              {money(selection.standardPrice ?? selection.price)}
            </span>
          </div>
          <div className="flex justify-between text-xs font-semibold text-green-700">
            <span>
              {isLeaflet
                ? `Leaflet discount ${selection.discountPercent ?? 20}%`
                : "Same-visit bundle saving"}
            </span>
            <span>−{money(selection.discountAmount ?? 0)}</span>
          </div>
          <div className="flex justify-between text-xs font-bold text-navy-900 border-t border-green-200 pt-1 mt-1">
            <span>Cleaning price after discount</span>
            <span>{money(selection.price)}</span>
          </div>
          {isLeaflet && (
            <p className="text-[10px] text-silver-500 pt-1">
              {DISCOUNT_MIN_NOTE}
            </p>
          )}
        </div>
      )}

      {cleaningLines.length > 0 && (
        <div className="border-t border-[#E3E7EE] px-5 py-3 text-sm text-navy-900">
          <p className="font-semibold">Your cleaning list</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {cleaningLines.map((line, index) => <li key={index}>{line}</li>)}
          </ul>
        </div>
      )}
      {/* Only show the minimum breakdown when it sets the price. */}
      {!hasOffer && selection.minimumApplied && (
        <div
          className="px-5 py-3 border-t border-[#E3E7EE] space-y-1"
          style={{ background: "#fffbeb" }}
        >
          <div className="flex justify-between text-xs text-silver-600">
            <span>Service subtotal</span>
            <span>
              {money(selection.subtotalBeforeMinimum ?? selection.price)}
            </span>
          </div>
          <div className="flex justify-between text-xs font-semibold text-amber-700">
            <span>Minimum booking charge</span>
            <span>{money(CARPET_MIN_BOOKING)}</span>
          </div>
          <div className="flex justify-between text-xs font-bold text-navy-900 border-t border-amber-200 pt-1 mt-1">
            <span>Cleaning price</span>
            <span>{money(selection.price)}</span>
          </div>
          {isLeaflet && (
            <p className="text-[10px] text-amber-700 pt-1">
              {DISCOUNT_MIN_NOTE}
            </p>
          )}
        </div>
      )}

      <div
        className="px-5 py-2.5 border-t border-[#E3E7EE]"
        style={{ background: "#F7F8FA" }}
      >
        <span className="text-sm text-navy-800">
          <strong>No payment now.</strong> Parking and the Congestion Charge are separate, if needed.
        </span>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

interface FormData {
  fullName: string;
  address: string;
  postcode: string;
  phone: string;
  email: string;
  date: string;
  time: string;
  message: string;
  parkingAvailable: ParkingAnswer;
  congestionZone: CongestionAnswer;
}

const EMPTY_FORM: FormData = {
  fullName: '', address: '', postcode: '', phone: '', email: '', date: '',
  time: '', message: '', parkingAvailable: '', congestionZone: '',
};

type RequestAcknowledgement = { kind: 'restored' } | {
  kind: 'submitted'; reference: string; total: number;
  service: string; date: string; time: string;
};

const REQUIRED_DATE_ERROR = "Please choose your preferred date.";
const PAST_DATE_ERROR = "Please choose a date that has not already passed.";
const REQUIRED_TIME_ERROR = "Please choose your preferred arrival window.";
const REQUIRED_PARKING_ERROR =
  "Please tell us whether free parking is available for our cleaning team.";
const REQUIRED_CONGESTION_ERROR =
  "Please tell us whether the property is inside the Congestion Charge zone.";

// Surcharge for a given parking/Congestion Charge answer — £0 for the
// no-extra-cost answer, the centralised estimate otherwise (mirrors
// api/servicePrices.js's accessSurcharge, the server-side authority).
function parkingSurcharge(answer: ParkingAnswer): number {
  return answer === "no" || answer === "not_sure" ? PARKING_ESTIMATE : 0;
}

type FormErrors = Partial<Record<keyof FormData, string>>;

// Document order of the validated controls, used to build the error summary
// so its entries always read top-to-bottom in the order the fields appear.
//
// `target` is the id of the control a summary entry focuses, where one
// exists. The two access questions are groups of `aria-pressed` buttons with
// no single labelled control, and the entry for those falls back to the
// existing `[data-error="true"]` container — the same hook the
// scroll-to-first-invalid behaviour already uses.
// `label` is the summary's own wording — the field name, not a copy of the
// inline message. Repeating the full sentence in both places makes a screen
// reader read each problem twice and gives a sighted user two identical
// blocks of red text to compare. The summary answers "which fields?", the
// inline error answers "what exactly is wrong with this one?".
const SUMMARY_FIELDS: ReadonlyArray<{
  key: keyof FormData;
  label: string;
  target?: string;
}> = [
  { key: "fullName", label: "Full name", target: "booking-fullName" },
  { key: "address", label: "Address", target: "booking-address" },
  { key: "postcode", label: "Postcode", target: "booking-postcode" },
  { key: "phone", label: "Phone number", target: "booking-phone" },
  { key: "email", label: "Email address", target: "booking-email" },
  { key: "date", label: "Preferred date", target: "booking-date" },
  { key: "time", label: "Preferred arrival window", target: "booking-time" },
  { key: "parkingAvailable", label: "Parking availability" },
  { key: "congestionZone", label: "Congestion Charge zone" },
];

export default function BookingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const requestStarted = useRef(false);
  const [selection, setSelection] = useState<BookingSelection | null>(() =>
    readBookingHandoff(location.state)?.selection ?? readStoredBookingSelection());
  const [showSelector, setShowSelector] = useState(false);
  const [requestedService, setRequestedService] = useState<HomepageQuoteService | null>(null);
  const [form, setForm] = useState<FormData>({ ...EMPTY_FORM });
  const scheduleClock = useScheduleClock();
  const arrivalWindows = availableBookingWindows(form.date, scheduleClock);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [quoteNeedsReview, setQuoteNeedsReview] = useState(false);
  const [currentEstimate, setCurrentEstimate] = useState<number | null>(null);
  const [requestComplete, setRequestComplete] = useState<RequestAcknowledgement | null>(() =>
    !readBookingHandoff(location.state)?.selection && hasBookingAcknowledgement()
      ? { kind: 'restored' } : null);
  const [honeypot, setHoneypot] = useState("");
  const formTopRef = useRef<HTMLDivElement>(null);
  const requestSuccessRef = useRef<HTMLElement>(null);
  useEffect(() => { if (requestComplete) requestSuccessRef.current?.focus(); }, [requestComplete]);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  // Only true after a blocked submit. Without this the summary would appear
  // while someone is still filling the form in, which is noisier than useful.
  const [showErrorSummary, setShowErrorSummary] = useState(false);

  // ── Restore booking-form draft on mount (before any user input) ───────────
  useEffect(() => {
    if (requestComplete) return;
    // A fresh calculator handoff is an explicit new request, unlike a refresh
    // of the old success screen. It must not inherit the previous marker.
    if (readBookingHandoff(location.state)?.selection) clearBookingAcknowledgement();
    const draft = loadDraft();
    if (draft) {
      setForm((current) => ({
        ...current,
        ...draft,
        parkingAvailable: draft.parkingAvailable ?? "",
        congestionZone: draft.congestionZone ?? "",
      }));
    }
    // Restore only on mount; later edits are owned by this form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Route state is the primary handoff. Storage is optional refresh recovery.
  useEffect(() => {
    // Legacy URL params (?service=X&price=Y) are no longer accepted because they
    // carry no quoteConfig and the server now requires one for price authority.
    // Silently discard the params so the user sees the calculator and generates
    // a valid selection with server-verifiable pricing.
    // No query values are price-authoritative. Remove all of them after the
    // legacy hand-off has been handled so stale prices, tracking parameters and
    // unsupported service names are not left in the address bar.
    if (window.location.search) window.history.replaceState(window.history.state, "", "/booking");
  }, []);

  // ── Callbacks ──────────────────────────────────────────────────────────────
  const handleBook = (sel: BookingSelection) => {
    setSelection(sel);
    setShowSelector(false);
    storeBookingSelection(sel);
    navigate('/booking', { replace: true, state: bookingRouteState(sel, '/booking') });
    window.scrollTo({ top: 0, behavior: requestedScrollBehavior() });
  };

  const carpetQuote = selection?.quoteConfig?.service === 'deep' && selection.quoteConfig.deepService === 'carpet_upholstery'
    ? selection.quoteConfig : undefined;
  const handleChangeService = () => {
    if (carpetQuote) setRequestedService(null);
    setShowSelector(true);
    window.scrollTo({ top: 0, behavior: requestedScrollBehavior() });
  };

  const handleNewRequest = () => {
    clearBookingAcknowledgement();
    clearQuoteBasket();
    clearSubmissionIdentity('booking');
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* Storage is optional. */ }
    setRequestComplete(null);
    setSelection(null);
    setShowSelector(false);
    setRequestedService(null);
    setForm({ ...EMPTY_FORM });
    setErrors({});
    setShowErrorSummary(false);
    setSubmitError('');
    setQuoteNeedsReview(false);
    setCurrentEstimate(null);
    requestStarted.current = false;
    navigate('/booking', { replace: true, state: null });
  };

  const diagnosticService = selection?.quoteConfig?.service === 'deep'
    ? selection.quoteConfig.deepService : selection?.quoteConfig?.service;
  const startRequest = () => {
    if (requestStarted.current) return;
    requestStarted.current = true;
    trackBookingFormDiagnostic('start', diagnosticService);
  };

  const setField =
    (field: keyof FormData) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => {
      startRequest();
      const next = { ...form, [field]: e.target.value };
      if (field === 'date' && !availableBookingWindows(next.date).includes(next.time)) next.time = '';
      setForm(next);
      saveDraft(next);
      setErrors((err) => ({ ...err, [field]: undefined, contact: undefined }));
      setSubmitError("");
    };

  // Button-group choices (parking / congestion) aren't native form inputs,
  // so they set a value directly rather than reading e.target.value.
  const setChoice = <K extends "parkingAvailable" | "congestionZone">(
    field: K,
    value: FormData[K],
  ) => {
    startRequest();
    const next = { ...form, [field]: value };
    setForm(next);
    saveDraft(next);
    setErrors((err) => ({ ...err, [field]: undefined }));
    setSubmitError("");
  };

  const validate = (): boolean => {
    const e: FormErrors = {};
    if (!isValidBookingName(form.fullName)) e.fullName = "Please enter your full name.";
    if (!form.address.trim()) e.address = "Please enter your address.";
    if (!validPostcode(form.postcode))
      e.postcode = "Please enter a valid UK postcode.";
    if (!form.phone.trim())
      e.phone = "Please enter a phone number so we can confirm availability.";
    else if (!validPhone(form.phone))
      e.phone = "Please enter a valid phone number.";
    if (!form.email.trim())
      e.email = "Please enter an email address for your booking confirmation.";
    else if (!isValidBookingEmail(form.email))
      e.email = "Please enter a valid email address.";
    if (!form.date) e.date = REQUIRED_DATE_ERROR;
    else if (!isValidBookingDate(form.date)) e.date = "Please choose a valid date.";
    else if (form.date < todayLondonIsoDate()) e.date = PAST_DATE_ERROR;
    if (!form.time) e.time = REQUIRED_TIME_ERROR;
    else if (!availableBookingWindows(form.date).includes(form.time)) e.time = ARRIVAL_WINDOW_ERROR;
    if (!form.parkingAvailable) e.parkingAvailable = REQUIRED_PARKING_ERROR;
    if (!form.congestionZone) e.congestionZone = REQUIRED_CONGESTION_ERROR;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  // Every current error, in document order, with the control it points at.
  const errorSummaryItems = SUMMARY_FIELDS.flatMap(({ key, label, target }) => {
    const message = errors[key];
    return message ? [{ key, label, target }] : [];
  });

  // Move focus to the control a summary entry names. Anchor navigation alone
  // scrolls but does not focus a non-anchor target in every browser, and the
  // access questions have no id to link to at all, so this does both
  // explicitly rather than relying on default `href="#id"` behaviour.
  const focusSummaryTarget = (
    event: React.MouseEvent<HTMLAnchorElement>,
    item: { key: keyof FormData; target?: string },
  ) => {
    event.preventDefault();

    const el = item.target
      ? document.getElementById(item.target)
      : formTopRef.current
          ?.querySelector<HTMLElement>(`[data-summary-target="${item.key}"]`)
          ?.querySelector<HTMLElement>("input, select, textarea, button");

    el?.scrollIntoView({ behavior: requestedScrollBehavior(), block: "center" });
    el?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || quoteNeedsReview) return;

    const fieldsValid = validate();

    if (!fieldsValid || !selection) {
      if (selection) trackBookingFormDiagnostic('invalid_fields', diagnosticService);
      setShowErrorSummary(true);
      // State updates are rendered on the next frame. Move the viewport and
      // keyboard focus to the summary: it names every problem at once, and
      // its links jump to the individual controls. Focusing the summary
      // rather than the first invalid field is what lets a screen-reader user
      // hear how many errors there are before being dropped into one of them.
      requestAnimationFrame(() => {
        const summary = errorSummaryRef.current;
        if (summary) {
          summary.scrollIntoView({ behavior: requestedScrollBehavior(), block: "center" });
          summary.focus();
          return;
        }
        // Fallback if the summary is not rendered for any reason: preserve the
        // previous scroll-and-focus-first-invalid behaviour.
        const el = formTopRef.current?.querySelector<HTMLElement>(
          '[data-error="true"]',
        );
        el?.scrollIntoView({ behavior: requestedScrollBehavior(), block: "center" });
        el?.querySelector<HTMLElement>(
          "input, select, textarea, button",
        )?.focus();
      });
      return;
    }

    // Sending an already complete restored draft may be the first real action.
    startRequest();
    setShowErrorSummary(false);

    setSubmitting(true);
    setSubmitError("");

    const attribution = getAttribution();
    const content = {
      pricebookVersion: PRICEBOOK_VERSION,
      service: selection.serviceName,
      price: totalWithAccessCharges,
      quoteConfig: {
        ...selection.quoteConfig,
        parkingAvailable: form.parkingAvailable,
        congestionZone: form.congestionZone,
      },
      fullName: form.fullName.trim(),
      address: form.address.trim(),
      postcode: form.postcode.trim().toUpperCase(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      date: form.date,
      time: form.time,
      message: form.message.trim(),
      _honeypot: honeypot,
      // Eligibility also travels with a minimum-priced basket so the server
      // applies the floor after the same promotion as the calculator.
      offer_code: selection.quoteConfig?.promoCode ?? selection.offerCode,
      ...(selection.offerCode
        ? {
            discount_percent: selection.discountPercent ?? null,
            standard_total: selection.standardPrice ?? null,
            discount_amount: selection.discountAmount ?? null,
            final_total_after_discount: selection.price,
          }
        : {}),
    };
    const payload = {
      ...content,
      first_source: attribution.first_source,
      last_source: attribution.last_source,
      landing_page: attribution.landing_page,
      first_touch_at: attribution.first_touch_at,
      utm_source: attribution.utm_source,
      utm_medium: attribution.utm_medium,
      utm_campaign: attribution.utm_campaign,
      utm_content: attribution.utm_content,
      utm_term: attribution.utm_term,
      gclid: attribution.gclid,
      gbraid: attribution.gbraid,
      wbraid: attribution.wbraid,
      measurement_consent: attribution.measurement_consent,
    };

    try {
      const requestKey = await submissionIdentity("booking", content, payload);
      const ga4Context = await getGa4BookingContext().catch(() => null);
      const res = await fetch(BACKEND_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...payload, ...getBookingAttribution(), offer_code: payload.offer_code, discount_percent: payload.discount_percent, requestKey, ...(ga4Context ? { ga4_context: ga4Context } : {}) }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await res.json();
      if (res.status === 400 && data.error === ARRIVAL_WINDOW_ERROR) {
        trackBookingFormDiagnostic('arrival_window', diagnosticService);
        setErrors({ time: ARRIVAL_WINDOW_ERROR });
        setShowErrorSummary(true);
        setSubmitting(false);
        return;
      }
      if (res.status === 409 && data.code === 'price_changed') {
        setQuoteNeedsReview(true);
        setCurrentEstimate(
          Number.isFinite(data.currentTotal) ? data.currentTotal : null,
        );
      }
      if (!res.ok || !data.ok || !data.bookingRef)
        throw new Error(data.error || "Request could not be saved.");

      setRequestComplete({
        kind: 'submitted',
        reference: data.bookingRef,
        total: Number.isFinite(data.total)
          ? data.total
          : payload.price,
        service: payload.service,
        date: payload.date,
        time: payload.time,
      });
      rememberBookingAcknowledgement();
      setSubmitting(false);
      // Once the server saved the request, optional local cleanup or analytics
      // must never turn that success into an invitation to submit it again.
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* Storage can be blocked. */
      }
      clearQuoteBasket();
      clearSubmissionIdentity("booking");
      // A successful request must not re-open its old quote on refresh.
      try { navigate('/booking', { replace: true, state: null }); } catch { /* The saved request is authoritative. */ }
      try {
        trackBookingRequestSubmitted(diagnosticService ?? 'other', data.requestId);
      } catch {
        /* The saved request is authoritative. */
      }
      try {
        window.scrollTo({ top: 0, behavior: requestedScrollBehavior() });
      } catch {
        /* Success does not require scrolling. */
      }
    } catch (err) {
      setSubmitting(false);
      setSubmitError(
        "Sorry, something went wrong. Please try again or message us on WhatsApp.",
      );
      trackFunnelStep("form_error", diagnosticService ?? 'other');
      if (
        err instanceof Error &&
        !/fetch|network|json|timeout|abort/i.test(err.message)
      )
        setSubmitError(err.message);
    }
  };

  // Access charges (parking / Congestion Charge) are answered on this page,
  // after the quote calculator already produced selection.price — so the
  // displayed estimate must account for them here.
  const parkingCharge = parkingSurcharge(form.parkingAvailable);
  const chargeFreeDate = isCongestionChargeFreeDate(form.date);
  const inZoneOrUnsure = form.congestionZone === 'yes' || form.congestionZone === 'not_sure';
  const congestionCharge = inZoneOrUnsure && !chargeFreeDate ? CONGESTION_CHARGE : 0;
  const accessAnswered = Boolean(form.parkingAvailable && form.congestionZone);
  const hasAccessEstimate = parkingCharge > 0 || congestionCharge > 0;
  const cleaningLabel = selection?.quoteConfig?.carpetCondition === 'heavy' ? 'Cleaning estimate' : 'Cleaning price';
  const totalWithAccessCharges = (
    Math.round((selection?.price ?? 0) * 100) + Math.round(parkingCharge * 100) + Math.round(congestionCharge * 100)
  ) / 100;
  const cleaningConfig = { ...selection?.quoteConfig, parkingAvailable: '', congestionZone: '' };
  const cleaningLines = formatBookingItemLines(cleaningConfig);
  const message = selection ? [
    `Hi VVE Clean, I'd like to request ${selection.serviceName}.`,
    `${cleaningLabel}: ${money(selection.price)}`,
    ...formatBookingItemLines({ ...cleaningConfig, parkingAvailable: form.parkingAvailable, congestionZone: form.congestionZone, serviceDate: form.date }),
    ...(selection.offerCode === 'BUNDLE' && selection.discountAmount && selection.standardPrice ? [
      `Cleaning before discount: ${money(selection.standardPrice)}`,
      `Same-visit bundle saving: −${money(selection.discountAmount)}`,
    ] : []),
    ...(selection.offerCode === 'LEAFLET20' && selection.discountAmount && selection.standardPrice ? [
      `Cleaning before discount: ${money(selection.standardPrice)}`,
      `Leaflet discount ${selection.discountPercent ?? 20}%: −${money(selection.discountAmount)}`,
    ] : []),
    ...(selection.minimumApplied && selection.subtotalBeforeMinimum != null ? [
      `Subtotal before minimum: ${money(selection.subtotalBeforeMinimum)}`,
      `${money(CARPET_MIN_BOOKING)} minimum booking charge applies.`,
    ] : []),
    `Estimated total: ${money(totalWithAccessCharges)}`,
    ...(!accessAnswered || hasAccessEstimate ? ['Please confirm any parking or Congestion Charge costs.'] : []),
  ].join('\n') : "Hi VVE Clean, I'd like to book a cleaning service.";
  const waLink = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;

  // ── CSS helpers ────────────────────────────────────────────────────────────
  const inputCls = (field: keyof FormData) =>
    // 16px minimum on mobile — below this, iOS Safari auto-zooms the page on
    // focus, which is jarring mid-checkout.
    `w-full rounded-xl border-[1.5px] px-3.5 py-3 text-[16px] outline-none transition-colors font-sans ${
      errors[field]
        ? "border-[#D14343] bg-red-50 text-navy-900"
        : "border-[#E3E7EE] bg-white text-navy-900 focus:border-[#0369a1]"
    }`;

  // A saved request takes precedence over the now-cleared quote selection.
  if (requestComplete) {
    return (
      <div className="wb-legacy wb-booking min-h-screen" style={{ background: "#f9f9f5" }}>
        <BookingHeader isLeaflet={selection?.offerCode === "LEAFLET20"} />
        <main id="main-content" ref={requestSuccessRef} tabIndex={-1} aria-labelledby="booking-request-heading" className="mx-auto max-w-xl px-4 py-16">
          <div className="rounded-3xl border border-green-200 bg-white p-7 text-center shadow-xl sm:p-10">
            <div
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700"
              aria-hidden="true"
            >
              <CheckCircle2 size={30} />
            </div>
            <h1 id="booking-request-heading" className="mt-5 font-display text-3xl font-bold text-navy-900">
              Your request is with our team
            </h1>
            <p className="mt-3 text-base leading-relaxed text-silver-700">
              No payment has been taken. Your preferred time is still a request. We’ll contact you to confirm the price and availability.
            </p>
            {requestComplete.kind === 'submitted' ? <>
            <div className="mt-5 rounded-2xl bg-silver-100 px-4 py-3">
              <p className="text-xs font-bold uppercase tracking-widest text-silver-600">
                Request reference
              </p>
              <p className="mt-1 font-display text-xl font-bold text-navy-900">
                {requestComplete.reference}
              </p>
            </div>
            <dl className="mt-5 space-y-2 text-left text-sm">
              <div>
                <dt className="font-semibold">Service requested</dt>
                <dd>{requestComplete.service}</dd>
              </div>
              <div>
                <dt className="font-semibold">Preferred visit</dt>
                <dd>
                  {requestComplete.date} · {requestComplete.time}
                </dd>
              </div>
              <div>
                <dt className="font-semibold">Estimated total</dt>
                <dd>{money(requestComplete.total)}</dd>
              </div>
            </dl>
            </> : <p className="mt-5 rounded-2xl bg-silver-100 px-4 py-4 text-sm text-silver-700">
              Your request was saved recently in this browser tab. You do not need
              to send it again. Check your email for the request details, or contact
              us if you need help.
            </p>}
            <p className="mt-5 text-sm leading-relaxed text-silver-600">
              If your job needs a deposit, we’ll tell you before you agree and email you the payment details. You’ll receive a separate email confirming your appointment.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <a
                href={BOOKING_WA}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp inline-flex min-h-[48px] items-center justify-center rounded-xl px-6 font-bold"
              >
                Message us on WhatsApp
              </a>
              <Link
                to="/"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border-2 border-royal-600 px-6 font-bold text-royal-700 hover:bg-royal-50"
              >
                Return home
              </Link>
            </div>
            <button type="button" onClick={handleNewRequest} className="mt-5 min-h-[44px] px-3 text-sm font-semibold text-royal-700 underline underline-offset-4">
              Start another request
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ─── Show quote selector (no selection yet, or user clicked Change service) ─
  if (!selection || showSelector) {
    return (
      <div className="wb-legacy wb-booking min-h-screen" style={{ background: "#f9f9f5" }}>
        <BookingHeader isLeaflet={selection?.offerCode === "LEAFLET20"} selection={selection} />
        <main id="main-content">
          <StepIndicator current={1} />
          <h1 className="sr-only">
            Choose a cleaning service and see your price
          </h1>
          {showSelector && selection && (
            <div className="max-w-5xl mx-auto px-4 pt-5 pb-1 text-center">
              <p className="text-sm text-silver-600">
                Selecting a new service will update your booking below.
              </p>
            </div>
          )}
          <QuoteCalculator key={requestedService ?? "choose-service"} onBook={handleBook} aboveFold homepageMode
            editingQuote={carpetQuote}
            homepageService={requestedService} onHomepageServiceChange={setRequestedService} />
        </main>
      </div>
    );
  }

  return (
    <div className="wb-legacy wb-booking min-h-screen" style={{ background: "#f9f9f5" }}>
      <BookingHeader isLeaflet={selection?.offerCode === "LEAFLET20"} selection={selection} whatsappHref={waLink} />
      <nav aria-label="Booking progress">
        <StepIndicator current={2} />
      </nav>

      <main
        id="main-content"
        className="max-w-xl mx-auto px-4 py-7 pb-24"
        ref={formTopRef}
      >
        {/* Page title */}
        <div className="mb-5">
          <h1 className="font-display text-2xl font-bold text-navy-900 mb-1">
            Request a preferred cleaning time
          </h1>
          <p className="text-silver-600 text-sm">
            Add your details and preferred time. We’ll contact you to agree the
            work, final price and arrival time before any payment.
          </p>
        </div>

        {!quoteNeedsReview && <AvailabilityCheck
          number={WA_NUMBER} now={scheduleClock} initialPostcode={form.postcode} initialDate={form.date}
          quote={[selection.serviceName, ...cleaningLines, cleaningLabel + ' ' + money(selection.price)].join('\n')}
        />}

        {/* Selected service card */}
        <ServiceCard
          cleaningLines={cleaningLines}
          selection={selection}
          onChangeService={handleChangeService}
        />

        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4"
        >
          <input
            type="text"
            name="companyWebsite"
            value={honeypot}
            onChange={(event) => setHoneypot(event.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute -left-[9999px] h-px w-px opacity-0"
          />

          {/* ── Error summary ──────────────────────────────────────────────────
              Rendered only after a blocked submit. It is focusable (tabIndex
              -1) and receives focus on submit, so a screen-reader user hears
              the whole list before being moved into any one field. role
              ="alert" is deliberately not used here: focusing the container
              already announces it, and an assertive live region would speak
              over the heading as focus lands. */}
          {showErrorSummary && errorSummaryItems.length > 0 && (
            <div
              ref={errorSummaryRef}
              tabIndex={-1}
              aria-labelledby="booking-error-summary-heading"
              className="rounded-2xl border-[1.5px] border-[#D14343] bg-red-50 p-4 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D14343]"
            >
              <h2
                id="booking-error-summary-heading"
                className="font-display text-base font-bold"
                style={{ color: "#8C2020" }}
              >
                {errorSummaryItems.length === 1
                  ? "There is 1 problem with your booking request"
                  : `There are ${errorSummaryItems.length} problems with your booking request`}
              </h2>
              <ul className="mt-2 space-y-1.5">
                {errorSummaryItems.map((item) => (
                  <li key={item.key}>
                    <a
                      href={item.target ? `#${item.target}` : "#main-content"}
                      onClick={(event) => focusSummaryTarget(event, item)}
                      className="text-sm underline underline-offset-2 hover:no-underline"
                      style={{ color: "#8C2020" }}
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ── Step 1: Property details ────────────────────────────────────── */}
          <div className="bg-white border border-[#E3E7EE] rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#0369a1] text-white text-xs font-bold flex items-center justify-center">
                1
              </span>
              <span className="text-navy-900 text-sm font-semibold">
                Property details
              </span>
            </div>

            <div data-error={!!errors.fullName}>
              <label
                htmlFor="booking-fullName"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Full name <span style={{ color: "#D14343" }}>*</span>
              </label>
              <input
                id="booking-fullName"
                type="text"
                value={form.fullName}
                onChange={setField("fullName")}
                placeholder="Jane Smith"
                autoComplete="name"
                required
                aria-required="true"
                aria-invalid={!!errors.fullName}
                aria-describedby={
                  errors.fullName ? "fullName-error" : undefined
                }
                className={inputCls("fullName")}
              />
              {errors.fullName && (
                <p
                  id="fullName-error"
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.fullName}
                </p>
              )}
            </div>

            <div data-error={!!errors.address}>
              <label
                htmlFor="booking-address"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Address <span style={{ color: "#D14343" }}>*</span>
              </label>
              <input
                id="booking-address"
                type="text"
                value={form.address}
                onChange={setField("address")}
                placeholder="12 High Street, London"
                autoComplete="street-address"
                required
                aria-required="true"
                aria-invalid={!!errors.address}
                aria-describedby={errors.address ? "address-error" : undefined}
                className={inputCls("address")}
              />
              {errors.address && (
                <p
                  id="address-error"
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.address}
                </p>
              )}
            </div>

            <div data-error={!!errors.postcode}>
              <label
                htmlFor="booking-postcode"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Postcode <span style={{ color: "#D14343" }}>*</span>
              </label>
              <input
                id="booking-postcode"
                type="text"
                value={form.postcode}
                onChange={setField("postcode")}
                placeholder="E8 1AA"
                autoComplete="postal-code"
                inputMode="text"
                required
                aria-required="true"
                style={{ textTransform: "uppercase" }}
                aria-invalid={!!errors.postcode}
                aria-describedby={
                  errors.postcode ? "postcode-error" : undefined
                }
                className={inputCls("postcode")}
              />
              {errors.postcode && (
                <p
                  id="postcode-error"
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.postcode}
                </p>
              )}
            </div>
          </div>

          {/* ── Step 2: Contact ─────────────────────────────────────────────── */}
          <div className="bg-white border border-[#E3E7EE] rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#0369a1] text-white text-xs font-bold flex items-center justify-center">
                2
              </span>
              <span className="text-navy-900 text-sm font-semibold">
                Contact
              </span>
            </div>

            <div data-error={!!errors.phone}>
              <label
                htmlFor="booking-phone"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Phone number <span style={{ color: "#D14343" }}>*</span>
              </label>
              <input
                id="booking-phone"
                type="tel"
                value={form.phone}
                onChange={setField("phone")}
                placeholder="07700 900000"
                autoComplete="tel"
                inputMode="tel"
                required
                aria-required="true"
                aria-invalid={!!errors.phone}
                aria-describedby={errors.phone ? "phone-error" : undefined}
                className={inputCls("phone")}
              />
              {errors.phone && (
                <p
                  id="phone-error"
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.phone}
                </p>
              )}
            </div>

            <div data-error={!!errors.email}>
              <label
                htmlFor="booking-email"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Email address <span style={{ color: "#D14343" }}>*</span>
              </label>
              <input
                id="booking-email"
                type="email"
                value={form.email}
                onChange={setField("email")}
                placeholder="you@example.com"
                autoComplete="email"
                inputMode="email"
                required
                aria-required="true"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? "email-error" : undefined}
                className={inputCls("email")}
              />
              {errors.email && (
                <p
                  id="email-error"
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.email}
                </p>
              )}
            </div>
          </div>

          {/* ── Step 3: When ────────────────────────────────────────────────── */}
          <div className="bg-white border border-[#E3E7EE] rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#0369a1] text-white text-xs font-bold flex items-center justify-center">
                3
              </span>
              <span className="text-navy-900 text-sm font-semibold">When?</span>
            </div>

            <p className="text-silver-600 text-xs -mt-2">
              Choose the time that suits you best. This is a request, not a
              confirmed appointment, and no payment is taken at this stage.
            </p>

            <div
              data-testid="booking-schedule-fields"
              className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div className="min-w-0" data-error={!!errors.date}>
                <label
                  htmlFor="booking-date"
                  className="block text-navy-900 font-semibold text-sm mb-1.5"
                >
                  Preferred date <span style={{ color: "#D14343" }}>*</span>
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={form.date}
                  onChange={setField("date")}
                  min={todayLondonIsoDate(scheduleClock)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.date}
                  aria-describedby={errors.date ? "date-error" : undefined}
                  className={`block h-12 w-full min-w-0 max-w-full box-border rounded-xl border-[1.5px] px-3.5 text-[16px] outline-none transition-colors font-sans ${
                    errors.date
                      ? "border-[#D14343] bg-red-50 text-navy-900"
                      : "border-[#E3E7EE] bg-white text-navy-900 focus:border-[#0369a1]"
                  }`}
                />
                {errors.date && (
                  <p
                    id="date-error"
                    role="alert"
                    aria-live="assertive"
                    className="text-xs mt-1"
                    style={{ color: "#D14343" }}
                  >
                    {errors.date}
                  </p>
                )}
              </div>
              <div className="min-w-0" data-error={!!errors.time}>
                <label
                  htmlFor="booking-time"
                  className="block text-navy-900 font-semibold text-sm mb-1.5"
                >
                  Preferred arrival window{" "}
                  <span style={{ color: "#D14343" }}>*</span>
                </label>
                <select
                  id="booking-time"
                  value={arrivalWindows.includes(form.time) ? form.time : ''}
                  onChange={setField("time")}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.time}
                  aria-describedby={errors.time ? "time-error" : undefined}
                  className={`block h-12 w-full min-w-0 max-w-full box-border rounded-xl border-[1.5px] pl-3.5 pr-10 text-[16px] outline-none transition-colors font-sans ${
                    errors.time
                      ? "border-[#D14343] bg-red-50 text-navy-900"
                      : "border-[#E3E7EE] bg-white text-navy-900 focus:border-[#0369a1]"
                  }`}
                >
                  <option value="">Select a window</option>
                  {arrivalWindows.map(window => <option key={window} value={window}>{window}</option>)}
                </select>
                {errors.time && (
                  <p
                    id="time-error"
                    role="alert"
                    aria-live="assertive"
                    className="text-xs mt-1"
                    style={{ color: "#D14343" }}
                  >
                    {errors.time}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="booking-notes"
                className="block text-navy-900 font-semibold text-sm mb-1.5"
              >
                Anything else?{" "}
                <span className="font-normal text-silver-500">(optional)</span>
              </label>
              <textarea
                id="booking-notes"
                value={form.message}
                onChange={setField("message")}
                rows={3}
                maxLength={500}
                placeholder="Access notes, number of rooms, pets, parking, anything we should know…"
                className="block w-full min-w-0 max-w-full box-border rounded-xl border-[1.5px] border-[#E3E7EE] bg-white px-3.5 py-3 text-[16px] text-navy-900 outline-none focus:border-[#0369a1] transition-colors font-sans resize-none"
              />
              <div className="flex justify-end mt-1">
                <span className="text-xs text-silver-600">
                  {form.message.length}/500
                </span>
              </div>
            </div>
          </div>

          {/* ── Step 4: Parking & Congestion Charge ─────────────────────────── */}
          <div className="bg-white border border-[#E3E7EE] rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#0369a1] text-white text-xs font-bold flex items-center justify-center">
                4
              </span>
              <span className="text-navy-900 text-sm font-semibold">
                Parking &amp; Congestion Charge
              </span>
            </div>

            <fieldset
              data-error={!!errors.parkingAvailable}
              data-summary-target="parkingAvailable"
            >
              <legend className="block text-navy-900 font-semibold text-sm mb-1.5">
                Is free parking available for our cleaning team?{" "}
                <span style={{ color: "#D14343" }}>*</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["yes", "Yes"],
                    ["no", "No"],
                    ["not_sure", "Not sure"],
                  ] as [ParkingAnswer, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setChoice("parkingAvailable", value)}
                    aria-pressed={form.parkingAvailable === value}
                    className={`min-h-[44px] py-2 px-1 rounded-xl border-[1.5px] text-sm font-semibold transition-colors ${
                      form.parkingAvailable === value
                        ? "border-[#0369a1] bg-[#f0f9ff] text-[#0369a1]"
                        : "border-[#E3E7EE] text-navy-800 hover:border-navy-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!accessAnswered && parkingCharge > 0 && (
                <p className="text-sm text-silver-600 mt-1.5">
                  We allow {money(parkingCharge)} for parking. You only pay the actual cost.
                </p>
              )}
              {errors.parkingAvailable && (
                <p
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.parkingAvailable}
                </p>
              )}
            </fieldset>

            <fieldset
              data-error={!!errors.congestionZone}
              data-summary-target="congestionZone"
            >
              <legend className="block text-navy-900 font-semibold text-sm mb-1.5">
                Is the property inside the Congestion Charge zone?{" "}
                <span style={{ color: "#D14343" }}>*</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["no", "No"],
                    ["yes", "Yes"],
                    ["not_sure", "Not sure"],
                  ] as [CongestionAnswer, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setChoice("congestionZone", value)}
                    aria-pressed={form.congestionZone === value}
                    className={`min-h-[44px] py-2 px-1 rounded-xl border-[1.5px] text-sm font-semibold transition-colors ${
                      form.congestionZone === value
                        ? "border-[#0369a1] bg-[#f0f9ff] text-[#0369a1]"
                        : "border-[#E3E7EE] text-navy-800 hover:border-navy-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {chargeFreeDate && (
                <p className="text-sm text-silver-600 mt-1.5">TfL does not charge on your chosen date.</p>
              )}
              {!accessAnswered && congestionCharge > 0 && (
                <p className="text-sm text-silver-600 mt-1.5">
                  We allow {money(congestionCharge)} if the charge applies to your visit.
                </p>
              )}
              {errors.congestionZone && (
                <p
                  role="alert"
                  className="text-xs mt-1"
                  style={{ color: "#D14343" }}
                >
                  {errors.congestionZone}
                </p>
              )}
            </fieldset>

            <div role="status" aria-label="Your price breakdown" aria-atomic="true">
              {accessAnswered && (
                <div className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-navy-900 tabular-nums">
                  <dl>
                    <div className="flex items-center justify-between gap-2 font-bold text-base">
                      <dt>{cleaningLabel}</dt>
                      <dd className="text-xl">{money(selection.price)}</dd>
                    </div>
                    {hasAccessEstimate && (
                      <>
                        <div className="flex justify-between gap-2 mt-2">
                          <dt>{parkingCharge ? 'Parking estimate' : 'Free parking'}</dt>
                          <dd>{parkingCharge ? '+' : ''}{money(parkingCharge)}</dd>
                        </div>
                        <div className="flex justify-between gap-2 mt-1">
                          <dt>{congestionCharge ? 'Congestion Charge estimate' : 'Congestion Charge'}</dt>
                          <dd>{congestionCharge ? '+' : ''}{money(congestionCharge)}</dd>
                        </div>
                        <div className="flex justify-between gap-2 font-semibold border-t border-slate-300 pt-2 mt-2">
                          <dt>Estimated total</dt>
                          <dd>{money(totalWithAccessCharges)}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <p className="mt-2 text-silver-600">
                    {hasAccessEstimate
                      ? 'We’ll check which charges apply. You only pay the actual cost, which may be lower or higher.'
                      : 'No additional parking or Congestion Charge costs expected.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Contextual proof and the payment handoff, once beside submit. */}
          <ServiceDecisionTrust
            service={selection.quoteConfig?.service !== 'deep' ? 'other'
              : selection.quoteConfig.deepService === 'end_of_tenancy' ? 'eot'
                : selection.quoteConfig.deepService === 'carpet_upholstery' ? 'carpet-upholstery' : 'other'}
            carpetCounts={selection.quoteConfig?.carpetCounts}
            eotPackage={selection.quoteConfig?.eotPackage}
          />

          {/* ── Submit error ────────────────────────────────────────────────── */}
          {(submitError || quoteNeedsReview) && (
            <div
              role="alert"
              className="rounded-xl px-4 py-3 text-sm border"
              style={{
                background: "#FCEDED",
                borderColor: "#F3C9C9",
                color: "#D14343",
              }}
            >
              <p>
                {submitError ||
                  "Please refresh and review your quote before sending."}
              </p>
              {quoteNeedsReview && (
                <>
                  {currentEstimate !== null && (
                    <p className="mt-2 font-semibold">
                      Current estimate: {money(currentEstimate)}
                    </p>
                  )}
                  <p className="mt-2">
                    Review the latest price before sending a new request. Your
                    contact and scheduling details stay in your draft when
                    browser storage is available.
                  </p>
                  <a
                    href={getQuoteOriginHref(
                      selection.offerCode === "LEAFLET20",
                      readBookingHandoff(location.state)?.quoteOrigin,
                    )}
                    onClick={() => {
                      saveDraft(form);
                      markQuoteRestore();
                    }}
                    className="mt-3 inline-flex min-h-[44px] items-center font-bold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Refresh and review quote
                  </a>
                </>
              )}
            </div>
          )}

          {/* ── Submit button ───────────────────────────────────────────────── */}
          <button
            type="submit"
            disabled={submitting || quoteNeedsReview}
            className="wb-cta w-full py-4 min-h-[44px] rounded-full font-bold text-white text-base transition-all duration-300 hover:opacity-90 hover:shadow-lg active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
            style={{ backgroundColor: "#0369a1" }}
          >
            {submitting ? (
              "Sending your request…"
            ) : (
              <>
                <CheckCircle2
                  className="h-5 w-5 flex-shrink-0"
                  aria-hidden="true"
                />
                Send request — no payment
              </>
            )}
          </button>

          <p className="text-center text-xs leading-relaxed text-silver-600">
            By sending this request, you agree that VVE Clean may contact you
            about it. See our{" "}
            <Link
              to="/privacy-policy"
              className="font-semibold text-[#0369a1] hover:underline"
            >
              Privacy Policy
            </Link>
            . Booking and cancellation terms apply once an appointment is
            confirmed.
          </p>

          {/* ── WhatsApp alternative ────────────────────────────────────────── */}
          <p className="text-center text-sm text-silver-600">
            Prefer to ask first?{" "}
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-green-700 hover:underline"
            >
              WhatsApp us →
            </a>
          </p>
        </form>
      </main>

      {/* Footer */}
      <footer
        style={{
          background: "#020b24",
          borderTop: "1px solid rgba(255,255,255,0.05)",
        }}
        className="py-8 px-6"
      >
        <div className="max-w-xl mx-auto flex flex-col items-center gap-4 text-center">
          <div>
            <div className="font-display font-bold text-2xl tracking-widest text-white">
              V<span style={{ color: "#b8960c" }}>V</span>E
            </div>
            <div
              className="text-[9px] tracking-[0.25em] font-semibold uppercase mt-0.5"
              style={{ color: "rgba(255,255,255,0.65)" }}
            >
              CLEAN
            </div>
          </div>
          <nav className="flex gap-4 flex-wrap justify-center">
            {[
              ["/", "Home"],
              ["/pricing", "Pricing"],
              ["/commercial", "Commercial"],
              ["/contact", "Contact"],
              ["/about#company-details", "Company details"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="text-xs transition-colors hover:text-white"
                style={{ color: "rgba(255,255,255,0.8)" }}
              >
                {label}
              </a>
            ))}
          </nav>
          <p
            className="text-[11px]"
            style={{ color: "rgba(255,255,255,0.65)" }}
          >
            © {new Date().getFullYear()} VVE Limited trading as VVE Clean.
            Registered in England and Wales. Company No. 17234391.
          </p>
        </div>
      </footer>
    </div>
  );
}
