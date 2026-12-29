# Google rating setup and checks

## Display

A public visit starts with a link to the Google reviews list. A fresh, validated Places API response adds the rating, review count, Google Maps credit and check date together. A disabled integration or unsuccessful lookup leaves the link usable without any numeric claim. The review-writing link remains a separate action.

Each visit shares one request across the mounted badges and client-side navigation. Reloading starts a new lookup. There is no polling, persistent snapshot or build-time count. While the visit remains open, the displayed date describes when the number was checked. The site allows one retry after 30 seconds for a temporary failure. A disabled integration, denied access or exhausted quota does not trigger that retry. Private booking-management pages make no rating request.

The website function `api/google-rating.js` queries the configured business only. Its requested fields are `rating,userRatingCount,attributions`. It returns the public aggregate and check time only. If additional provider credits would be needed, the site keeps the link alone. Individual customer reviews are separate from this feature.

## Phase 7 checks

The read-only Vercel check found all three settings scoped only to the November review preview branch. The production website and combined preview have no matching configuration. A link without a score is expected there. The combined phone demo is static and does not contact Places.

Run the website tests with simulated responses. The configured test in `src/components/GoogleBadge.test.tsx` exercises the actual server handler and browser hook together. Five visible placements share one aggregate request. The source checks always inspect both hardcoded scores and hardcoded counts. No real credentials or external requests are needed.

When assessing a future authorised deployment, use the website project's environment names and branch scope to diagnose a missing rating. Never print the key or send it in a message.

| HTTP result | Behaviour |
| --- | --- |
| 200 with a validated aggregate | Check the score, count and date against the intended business. |
| 200 with a null rating | The lookup is disabled, has incomplete settings or received a permanent provider rejection. Check settings and profile before retrying. |
| 403 or 429 | The browser does not retry. Check provider access and quota. |
| 503 | The browser allows one retry after 30 seconds. Check the provider response and any extra attribution requirements if this repeats. |

## Preview and release

1. The November setup was specific to the `codex/release-google-reviews-20261114` website preview. Check the scope on the actual deployment under review. Code merges do not transfer branch-specific environment variables.
2. Confirm VVE Clean’s Place ID, the dedicated server-side Places API (New) key restrictions, account limits and costs before enabling requests. The public endpoint can be requested directly. Set appropriate provider quotas and billing alerts. Never put credentials in chat, test output, repository files or browser-visible variables. [Google setup](https://developers.google.com/maps/documentation/places/web-service/get-api-key) · [Field billing tiers](https://developers.google.com/maps/documentation/places/web-service/data-fields)
3. Check Google Maps attribution, the website terms and privacy references against [Google’s policies](https://developers.google.com/maps/documentation/places/web-service/policies). Keep the company profile, public read link and review form aligned.
4. With the relevant approval, configure only the intended website environment using `GOOGLE_PLACES_API_KEY`, `GOOGLE_PLACES_PLACE_ID` and `GOOGLE_RATING_ENABLED`. Keep the switch off until configuration has been checked. No CRM or database update is needed.
5. Use simulated responses for automated tests. On an authorised hosted preview, verify that `/api/google-rating` returns the public aggregate for the correct profile. Compare phone and desktop displays across the homepage, services, booking and gallery. Check real profile links, the check date and the response after a fresh visit. A public link alone does not demonstrate successful activation.
6. After approval for the production release and its settings, repeat the checks there. If necessary, disable the integration in the intended environment and redeploy with approval. Keep the numeric fallback empty.
