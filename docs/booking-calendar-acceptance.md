# Booking calendar activation and recovery

Calendar sync stays off until the owner approves activation. The offline checks use an in-memory provider and synthetic bookings. A real Google connection remains unverified.

## Before activation

1. Review the four pending entries with past service dates in the CRM. Leave their status and attempts alone. Never move the activation timestamp backwards to replay old entries.
2. Use an isolated database, a dedicated secondary test calendar and a service account with event editing access only on that calendar. Keep domain-wide delegation and sharing administration off. The integration requests only `calendar.events`. Use a different account restricted to the separate VVE Clean calendar for any later approved live connection.
3. In the website worker and CRM server environments, set `BOOKING_CALENDAR_SERVICE_ACCOUNT_EMAIL`, `BOOKING_CALENDAR_PRIVATE_KEY` and the relevant secondary calendar ID ending in `@group.calendar.google.com`. `BOOKING_CALENDAR_TEST_ID` is mandatory for testing and hosted previews. Only live booking mode outside preview can select `BOOKING_CALENDAR_ID`. The two IDs must differ. Keep credentials server-side.
4. Set `BOOKING_CALENDAR_SYNC_FROM` to the agreed activation instant in UTC using `YYYY-MM-DDTHH:mm:ssZ` or milliseconds. Use the same value on both servers. Earlier messages are excluded, including manual retries. A missing or malformed timestamp or destination blocks sync. Set `BOOKING_CALENDAR_ENABLED=true` only for the approved environment. Turn it off to pause without clearing pending work.

## Isolated acceptance

- Confirm a synthetic booking without a deposit. Check that the next protected booking worker run creates one private arrival window. Calendar shows London time, an internal CRM link and no customer contact, address, price, scope, invite or default reminder.
- Propose a different date. The agreed window stays in place until customer acceptance. After acceptance verify the same event ID moved. Cancel and verify it disappeared. Repeat with a synthetic paid confirmation.
- Simulate an interrupted write in the offline fixture. A retry must recheck the same event, with no duplicate or extra email. For a provider failure inspect the CRM delivery history, correct configuration if needed and use the individual retry after five failed attempts. Verify the original four rows are untouched.
- The worker handles at most three eligible calendar rows after ordinary notifications and measurement work. It reclaims abandoned attempts after ten minutes. Past London dates and inactive bookings are suppressed. Missing or ambiguous London wall times on clock-change days require review.

## Local evidence

The CRM tests in `bookingIntegrations.test.js` and `bookingJourney.test.js` cover the provider lifecycle, rejected writes, stale claims, overlapping retries and a cancellation during insertion. Website `bookingJourneyWorker.test.js` covers cutover, limits, ordering and failure isolation. The active database function in `20260924120000_booking_measurement_canonical_events.sql` already queues the calendar messages. This change needs no new calendar migration. Verify the hosted function, account access and worker schedule separately before release.
