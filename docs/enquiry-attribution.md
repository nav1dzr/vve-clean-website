# Contact and After Builders attribution

Both forms read the current advertising choice immediately before submission. The separate marketing checkbox has no effect on this choice. The server requires a current, affirmative consent record, its timestamp and a valid original visit timestamp. It accepts at most one eligible click ID. Preview deployments retain no match data. When a refused or unverified retry matches an existing enquiry, it can remove attribution but cannot replace it.

## Staff workflow

In **Website enquiries**, open **Advertising measurement consent** only when a customer requests withdrawal. Check the customer’s request and confirm. This clears the source, suppresses eligible pending measurement on its linked booking and keeps the enquiry, notes, booking and email preference. A withdrawal from the linked booking also clears the source. Data already accepted by an external provider cannot be recalled here. Browser cookie settings apply to future submissions. Staff can handle an earlier enquiry without a booking reference.

## Release order

1. Test the SQL in an empty scratch database with the existing booking, CRM, enquiry and measurement migrations. Apply [the migration](../supabase/migrations/20261223164000_enquiry_attribution.sql) and run [the regression test](../tests/supabase/enquiryAttribution.test.sql) there. The test refuses a populated database and rolls back its fixtures.
2. Obtain explicit approval for the database and application release. Apply the reviewed migration first, then publish both website and CRM. No new secret, scheduler or Ads configuration is required. The next existing measurement cleanup removes legacy, unproven enquiry attribution. It preserves actual enquiries. That cleanup cannot be reversed by reverting the application.
3. Verify the authenticated CRM’s Boolean consent indicator with a synthetic record in an isolated environment, and check the existing maintenance worker for successful cleanup. No bulk re-attribution or replay. Keep fixtures out of live systems.

The manual draft must match the original enquiry ID, source pointer and email. Changing to an agency or other customer email deliberately omits attribution. Drafts remain manual with no web request key, hashes or GA4 identity. No extra conversion is created. A linked booking with consent and a valid click can qualify later only under the existing payment and reporting checks. Check that the current advertising policy version matches the browser, validator and database when it changes. No claims of delivery can be inferred from a local test.
