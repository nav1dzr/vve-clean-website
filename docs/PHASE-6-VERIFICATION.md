# Phase 6 · Booking operations, Calendar and measurement
23 December 2026 · Private preview, no release

## Booking operations

Staff record a personal reply in London time, the customer's agreement and an optional loss reason. Expired offers and unanswered requests remain unknown unless staff record a loss. A loss does not cancel a hold, issue a refund or contact anyone. The follow-up control cannot confirm a job. Conflict detection prevents an older tab overwriting a newer edit. The dashboard groups eight weeks by the Monday of the request's London week. Each booking counts once per stage. An appointment can be confirmed without a deposit. The deposited count is historical and includes later refunds. Do not use it as net revenue or as an advertising total.

The local sample screen uses the actual CRM components with in-memory records. Check the actual permission boundary and staff roles in an isolated hosted environment before release. Review any staff tests that were never labelled, as the filters cannot infer intent.

## Evidence

| Test | Result | Limit |
|---|---|---|
| P6-OPS | Five PostgreSQL checks on access, test exclusions, input validation, concurrent edits and week totals. Browser edits to different bookings stayed separate. | No live writes or messages. |
| P6-CAL | Confirm with or without a deposit, preserve the agreed appointment during a proposed move, move it once, retry, cancel, retry. One event at most. Tests include clock changes and recovery from interrupted writes. | In-memory Google substitute. Read-only checks located the separate VVE Clean calendar in London time and four pending entries for past dates. |
| P6-PAY | 27 database checks including duplicate allocation, partial and split safeguards, correction of ordinary bank entries and customer PDFs. | Keep allocation off. A refund after allocation still needs manual reconciliation. See [payment evidence](booking-payment-allocation-evidence.md). |
| P6-ATTR | Contact, After Builders and booking tests cover replay, consent, removal of attribution, original visit age, marked tests and the 90-day boundary across linked records and queues. | A saved enquiry can lack a browser acknowledgement if the response is lost. No fabricated event on retry. |
| P6-ADS | 19 isolated PostgreSQL cases ran the deferred triggers and claims. Card and verified bank deposits for the agreed £30 qualified once with the required evidence. Repeating the claim gave zero extra paid events. | No upload or provider receipt. A refund before dispatch blocks the pending conversion. Reconcile any later refund separately. |
| P6-GA | Mobile Chromium moved from a two-bedroom £339 tenancy quote to /booking within one document. One GA4 configuration and one route transition with acceptance. One start, one calculated quote even on fast handover, four steps and one booking start. Declined, ignored and withdrawn choices produced no subsequent custom events. No paid event or saved request on handover. | Built files were served locally under a simulated production origin with a dummy measurement ID. Google requests and writes were blocked. The test verifies the site's commands, not reception by Google. |

The form and quote events are diagnostics. The browser acknowledgement is separate from the saved lead. Only a server-verified payment can qualify as a purchase. A Google Ads deposit requires eligible advertising consent and click matching. GA4 uses separate analytics consent. The queues share a payment decision but have distinct identifiers. Never add a second Ads customer by importing the same GA4 purchase.

The site retains the existing Google Ads Consent Mode bootstrap. Denied defaults can still allow consent signals. Custom events now respect their specific category. VVE's GA4 web stream already has page loads, browser history, form and outbound interaction measurement enabled. There is no new router page-view event. See Google's [page-view guide](https://developers.google.com/analytics/devguides/collection/ga4/views) and [tag privacy controls](https://developers.google.com/tag-platform/security/guides/privacy). Review automatically collected links and form metadata in the isolated property before launch. Never send private URLs or customer details.

## Google account checks · read only

- Residential bids on form leads and phone leads. Booking Request Submitted is Primary. Deposit Paid from imported clicks is Secondary and awaiting conversions. The older website Booking Deposit Paid and Booking Started are Secondary and marked misconfigured. The legacy confirmation-page conversion exits immediately. Check the old action before retiring it. Do not enable a second paid action.
- Review the two primary call actions for overlap and revisit goals on paused Commercial before a restart. Changing what campaigns bid on is a separate decision.
- From 16 December through the time of this check on 23 December there was no eligible payment in the booking journey with which to prove receipt. When one occurs, compare the single qualifying ledger row with the paid outbox, accepted provider result and Ads reporting by conversion time. Check the same order again after a retry. Keep requests, confirmation, no-deposit jobs, invoice payments, payment links and tests out of paid totals. Do not backfill missing consent.

## Reproduction and release order

1. Run `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=4 --minWorkers=1` and `npm run build`. Repeat with `npm --prefix admin`.
2. With PostgreSQL 18 and Python 3, run `python scripts/validate-paid-reporting.py`. Set PGBIN to the installed binaries if needed. The runner creates a temporary single-user database. Its output lists Ads paid, GA4 purchase and repeat Ads claims in that order. It uses a minimal booking table, real measurement migrations and synthetic identifiers. The fixture in `tests/supabase/paidReporting.test.sql` is for that isolated setup only.
3. On the Windows test PC, run `node scripts/validate-booking-follow-up-db.mjs --run` and the separate [allocation checks](booking-payment-allocation-evidence.md). The isolated SQL cases also include `tests/supabase/enquiryAttribution.test.sql` and `tests/supabase/bookingMeasurementRetention.test.sql`.
4. Rehearse all earlier preview dependencies plus these four new migrations in order in an isolated database. Obtain separate approval before any production update. Never point the practice build at live records.
   - `20261223195314_booking_follow_up.sql`
   - `20261223195717_suppress_test_enquiry_attribution.sql`
   - `20261223195933_recheck_ga4_deposit.sql`
   - `20261223200325_bound_booking_measurement_retention.sql`
5. Verify the hosted CRM permissions and the [Calendar checklist](booking-calendar-acceptance.md) against a dedicated test calendar before activating any real writes. Verify GA4 on an isolated property with one fresh arrival, one change of route, withdrawal, and a private page. Compare actual received page views with the two expected views. Keep the production booking, deposit, Stripe and Ads settings unchanged pending approval.
