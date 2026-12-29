// Guards the one claim on this site a customer is most likely to check, and
// the one most likely to be challenged: the Google rating.
//
// Three components rendered a hardcoded "5.0" independently, and the hero badge
// announced "rated 5.0 out of 5 on Google" to screen readers. Nothing in the
// project held a verified rating or review count, and the live profile could
// not be read programmatically (the share link 302s to a Google consent wall).
//
// These tests enforce three rules:
//   1. no numeric rating may be displayed while VERIFIED_GOOGLE_RATING is null;
//   2. nor any aggregate star row, which is the same claim drawn instead of
//      written — a text scan cannot see it, so it is checked here by flag and
//      in components/ratingDisplay.test.tsx by rendering;
//   3. all scores and counts come from one checked response at runtime.

import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { googleRatingSourceLabel, googleReviewCountLabel, parseGoogleRating } from '../lib/googleRatingDisplay';
import {
  GOOGLE_RATING_ARIA_LABEL,
  GOOGLE_RATING_LABEL,
  HAS_VERIFIED_RATING,
  SHOW_AGGREGATE_STARS,
  VERIFIED_GOOGLE_RATING,
} from './googleRating';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(resolve(src, p), 'utf8');

/**
 * File contents with comments removed.
 *
 * The scans below look for a rating rendered to the customer. Several of these
 * files legitimately *quote* the removed "Rated 5.0 by genuine Google
 * reviewers" string in a comment explaining why it went — that documentation is
 * the point, and it must not trip the guard. Only executable code and JSX text
 * are checked.
 */
const readCode = (p: string) => read(p)
  .replace(/\/\*[\s\S]*?\*\//g, '')   // block and {/* JSX */} comments
  .replace(/(^|[^:])\/\/.*$/gm, '$1'); // line comments, sparing "https://"

/**
 * Every non-test source file, scanned for a stray rating claim.
 *
 * This was originally a hand-written list of three components — and it missed a
 * fourth copy in TrustBadges.tsx ("5.0 average rating"), which only surfaced in
 * a browser check. A hardcoded list guards the files someone remembered; this
 * guards the codebase.
 */
function sourceFiles(dir = src, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, acc);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

const SURFACES = sourceFiles()
  .map((f) => f.slice(src.length + 1).replace(/\\/g, '/'))
  .filter((f) => f !== 'data/googleRating.ts');

describe('the rating is centralised', () => {
  it('exposes a single verified-or-null source', () => {
    expect(HAS_VERIFIED_RATING).toBe(VERIFIED_GOOGLE_RATING !== null);
  });

  it('is read from that source by every surface that shows the badge', () => {
    for (const file of ['components/GoogleBadge.tsx', 'components/Reviews.tsx']) {
      expect(read(file), `${file} must not hardcode a rating`)
        .toMatch(/googleRating|useGoogleRating|GoogleBadge/);
    }
  });
});

describe('while the rating is unverified, nothing claims a number', () => {
  it('never embeds a snapshot or a numeric fallback in the website build', () => {
    expect(VERIFIED_GOOGLE_RATING).toBeNull();
    expect(GOOGLE_RATING_LABEL).toBe('Google Reviews');
    expect(GOOGLE_RATING_LABEL).not.toMatch(/\d/);
  });

  it('draws no aggregate stars either', () => {
    // Removing the digits alone left five filled gold stars beside the Google
    // logo, which states the same figure without writing it down. The two are
    // now gated on one flag. See components/ratingDisplay.test.tsx, which
    // renders the components and asserts on the pixels rather than the source.
    expect(SHOW_AGGREGATE_STARS).toBe(false);
  });

  it.each(SURFACES)('%s draws no unguarded five-star row', (file) => {
    const code = readCode(file);
    const fiveStars = /\[\s*1\s*,\s*2\s*,\s*3\s*,\s*4\s*,\s*5\s*\]|length:\s*5\s*\}/.test(code);
    if (!fiveStars) return;
    // A run of five star icons is a rating widget. It may only be rendered
    // behind the central flag, or from a per-item verified `rating` field.
    expect(code, `${file} maps five stars without gating them`)
      .toMatch(/SHOW_AGGREGATE_STARS|\brating\b/);
  });

  it('keeps the accessible name free of a rating claim', () => {
    // Screen-reader users were previously told "rated 5.0 out of 5 on Google".
    expect(GOOGLE_RATING_ARIA_LABEL).not.toMatch(/\d/);
    expect(GOOGLE_RATING_ARIA_LABEL).not.toMatch(/out of/i);
  });

  it.each(SURFACES)('%s hardcodes no star rating', (file) => {
    const code = readCode(file);
    // Catches "5.0", "Rated 5.0", "4.9 out of 5" and similar in JSX text.
    expect(code).not.toMatch(/>\s*[0-5]\.\d\s*</);
    expect(code).not.toMatch(/Rated\s+[0-5]\.\d/i);
    expect(code).not.toMatch(/[0-5]\.\d\s+out of\s+5/i);
  });

  it('publishes no aggregateRating in structured data', () => {
    // Marking up an unverifiable rating is what turns it into a rich-result
    // claim Google can penalise.
    const indexHtml = readFileSync(resolve(src, '../index.html'), 'utf8');
    expect(indexHtml).not.toMatch(/aggregateRating|ratingValue|reviewCount/);
  });
});

describe('when Google provides a fresh aggregate', () => {
  const sample = { value: 4.6, count: 107, verifiedOn: '2026-12-01T09:00:00Z', live: true };
  it('requires the score, count and check date together', () => {
    expect(parseGoogleRating(sample)).toEqual(sample);
    for (const field of Object.keys(sample)) {
      expect(parseGoogleRating({ ...sample, [field]: undefined })).toBeNull();
    }
  });

  it('derives the count and visit date from the same snapshot', () => {
    const snapshot = { ...parseGoogleRating(sample)!, live: false };
    expect(googleReviewCountLabel(snapshot.count)).toBe('107 reviews');
    expect(googleRatingSourceLabel(snapshot)).toBe('Checked 1 Dec 2026');
  });

  it.each(SURFACES)('%s hardcodes no Google review count', (file) => {
    expect(readCode(file)).not.toMatch(/\b\d+(?:,\d{3})*\s+(?:Google\s+)?reviews?\b/i);
  });
});

describe('the genuine review content is untouched', () => {
  it('still links to the Google reviews list', () => {
    expect(read('components/GoogleBrand.tsx'))
      .toContain("export const GOOGLE_READ_REVIEWS_LINK = 'https://www.google.com/maps/place//data=!4m4!3m3!1s0x26aa7415b170a881:0xefae08882640d180!9m1!1b1'");
  });

  it('still links to the real review-writing URL', () => {
    expect(read('components/GoogleBrand.tsx')).toContain('https://g.page/r/');
  });
});
