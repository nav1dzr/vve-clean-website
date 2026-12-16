# Verified booking deposits in Google Ads

## Release boundary

The opt-in website scope keeps the existing request event and adds one paid event per eligible booking. A website request remains a lead. A verified £30 deposit is the only event with a monetary value. The confirmation is an operational event. This release does not import GA4 purchase events or turn on another browser purchase tag.

The active request-only scope remains supported. Do not remove the scope to enable deposits. Removing all selection settings would permit the older, broader route. No Google Ads campaign, action, bidding, scheduler or CRM settings are changed by merging this code.

## Conditions for a paid event

1. A staff member sent the current agreement with a deposit after agreement and a payment deadline.
2. Before the hold expired the same booking received exactly 3,000 pence in GBP. For Stripe the customer reservation, checkout and live paid session must match. For bank transfers a staff member must verify and record the deposit with its reference.
3. The payment itself left the booking confirmed. A later manual review decision does not convert an ineligible payment into a marketing event. Test payments, fees, invoices, balances, cancellations, payments under review and refunds recorded before dispatch are excluded.
4. The event and booking must still have advertising consent, a matching eligible Google click identifier and no test flags. The new activation time applies to both occurrence and queue creation. There is no backfill.
5. The worker checks the record, performs Google's validation step and rechecks eligibility immediately before sending. One stable identity prevents replay. A lost response after sending stays on hold for review. A submitted upload is polled rather than resent.

No customer contact details, hashes or bank references are part of this scope's advertising payload. A bank deposit uses the booking event key. Stripe uses the matching session ID. A later refund after accepted reporting requires separate reconciliation.

## Controlled release

- Review the entire payment candidate including the legacy checkout cases. Require the normal repository approvals and checks. Confirm the absence of unresolved test failures and use the exact reviewed version.
- After explicit database approval, apply the reviewed migrations on VVE Website in order. First apply `supabase/migrations/20261213120000_paid_conversions_only_for_confirmed_deposits.sql` then `supabase/migrations/20261216120000_booking_request_and_deposit_claim.sql`. Check both deferred triggers, service-only RPC access, and existing request-only processing. Every migration must succeed before enabling the new scope.
- Release the code with the existing request-only selection. Verify the website and CRM. Keep the website as the only sender. Do not duplicate credentials in CRM.
- After explicit reporting approval, keep the original request cutoff and click-ID-only selection. Configure the website's `BOOKING_MEASUREMENT_DEPOSIT_SINCE` to a newly agreed UTC activation instant including milliseconds and Z. Set `BOOKING_MEASUREMENT_SCOPE` to `request_and_deposit` and redeploy the approved version. Leave action IDs and account authentication unchanged. Do not use customer rows for synthetic validation.
- Confirm in Google Ads that the upload-based Deposit Paid is distinct from Request Submitted. Leave the legacy web deposit, Booking Confirmed and GA4 purchase outside paid goals and any custom goals used for bids. Keep lead and call optimisation unchanged unless separately approved. Check the paused Commercial campaign's inherited goals before enabling it.
- For the first eligible genuine deposit, compare the unique payment and one paid outbox entry, the Google acceptance receipt, subsequent status and the action-level Ads report. A £30 event should appear only once. Observe a later poll for duplicates. Check the specific action in All conversions while it is secondary. Do not use aggregate lead counts to infer paid jobs. A provider acknowledgement alone cannot establish attribution.

## Stop and rollback

If validation, eligibility or deduplication fails, stop reporting or restore the request-only scope and redeploy using the reviewed process. Keep the original request cutoff and matching policy. Preserve receipts and held rows for reconciliation. Do not reset or replay old rows. Leave the new database checks in place unless a separately reviewed rollback is required.
