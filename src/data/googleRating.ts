// No build-time number. Only a verified response from the rating endpoint
// can put a score, count or aggregate star on the public site.
export interface VerifiedGoogleRating {
  /** The star rating shown on the live Google Business Profile. */
  value: number;
  /** The number of reviews behind the rating at the same check date. */
  count: number;
  /** ISO date the two numbers above were last checked against the profile. */
  verifiedOn: string;
}

/**
 * Server-rendered pages and unavailable integrations share a neutral link.
 * Never embed an old Google aggregate in a build or use it as test data.
 */
function readVerifiedRating(): VerifiedGoogleRating | null {
  return null;
}

export const VERIFIED_GOOGLE_RATING: VerifiedGoogleRating | null = readVerifiedRating();

/** True when the site is allowed to display a numeric rating. */
export const HAS_VERIFIED_RATING = VERIFIED_GOOGLE_RATING !== null;

/**
 * Whether an aggregate star row may be drawn.
 *
 * Deliberately the same condition as the number. Five filled stars are a
 * rating claim in pictorial form; they may only appear once the rating behind
 * them is real. Individual review cards are governed separately — see the
 * per-review `rating` field in components/Reviews.tsx.
 */
export const SHOW_AGGREGATE_STARS = HAS_VERIFIED_RATING;

/**
 * Short label for the badge. Falls back to wording that claims nothing beyond
 * the fact that a Google profile exists — which is verifiable by clicking it.
 */
export const GOOGLE_RATING_LABEL = VERIFIED_GOOGLE_RATING
  ? `${VERIFIED_GOOGLE_RATING.value} on Google`
  : 'Google Reviews';

/** Accessible name for the badge link. Never states a rating we cannot support. */
export const GOOGLE_RATING_ARIA_LABEL = VERIFIED_GOOGLE_RATING
  ? `VVE Clean is rated ${VERIFIED_GOOGLE_RATING.value} out of 5 on Google — read our Google reviews (opens in a new tab)`
  : 'Read our reviews on Google (opens in a new tab)';
