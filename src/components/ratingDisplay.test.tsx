// What the customer actually SEES about our Google rating.
//
// src/data/googleRating.test.ts scans source files for a written-out number.
// That caught "5.0" and missed the louder claim: a row of five filled gold
// stars beside a Google logo. It contains no digits, so a text scan passes it,
// and it was marked aria-hidden — which hides it from screen readers without
// making it any less of a claim to everyone else. Five filled stars *are*
// "5.0".
//
// These tests render the real components and assert on the rendered output, so
// they fail whichever way the claim comes back: as text, as an aria-label, or
// as pictures.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import GoogleBadge from './GoogleBadge';
import TrustBadges from './TrustBadges';
import Reviews from './Reviews';
import { useGoogleRating } from '../hooks/useGoogleRating';

vi.mock('../hooks/useGoogleRating', () => ({ useGoogleRating: vi.fn() }));
const snapshot = { value: 4.6, count: 107, verifiedOn: '2026-12-01T09:00:00Z', live: false };
beforeEach(() => { vi.mocked(useGoogleRating).mockReturnValue(null); });

/**
 * The largest number of sibling icons under any single parent.
 *
 * A star *rating* is always a run of icons in one container. A lone star on a
 * "Leave us a review" button is not. Counting siblings rather than looking for
 * a CSS class keeps this honest if the icon library, the colour utility or the
 * markup changes — the shape of a rating widget is what is being banned.
 */
function largestIconRun(container: HTMLElement): number {
  let largest = 0;
  for (const el of container.querySelectorAll('*')) {
    const svgKids = [...el.children].filter((c) => c.tagName.toLowerCase() === 'svg').length;
    if (svgKids > largest) largest = svgKids;
  }
  return largest;
}

/** Every accessible name in the tree, where a rating claim can also hide. */
function ariaText(container: HTMLElement): string {
  return [...container.querySelectorAll('[aria-label]')]
    .map((el) => el.getAttribute('aria-label') ?? '')
    .join(' | ');
}

describe('the hero Google badge, while the rating is unverified', () => {
  it('draws no star rating', () => {
    const { container } = render(<GoogleBadge />);
    expect(largestIconRun(container)).toBeLessThan(4);
  });

  it('shows no number', () => {
    const { container } = render(<GoogleBadge />);
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('still identifies itself as Google, and links there', () => {
    const { container } = render(<GoogleBadge />);
    // Neutral presentation, not a silent badge: the visitor is told what the
    // link is, and can go and read the reviews for themselves.
    expect(container.textContent).toMatch(/Google/i);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('https://www.google.com/maps/place//data=!4m4!3m3!1s0x26aa7415b170a881:0xefae08882640d180!9m1!1b1');
  });

  it('claims no rating in its accessible name', () => {
    const { container } = render(<GoogleBadge />);
    expect(ariaText(container)).not.toMatch(/\d/);
    expect(ariaText(container)).not.toMatch(/out of|star/i);
  });
});

describe('the reviews section, while the rating is unverified', () => {
  it('draws no aggregate star row in its heading badge', () => {
    const { container } = render(<Reviews />);
    expect(largestIconRun(container)).toBeLessThan(4);
  });

  it('shows no rating figure anywhere in the section', () => {
    const { container } = render(<Reviews />);
    expect(container.textContent).not.toMatch(/\b[0-5]\.\d\b/);
    expect(container.textContent).not.toMatch(/\d\s*(?:out of|\/)\s*5/i);
  });

  it('claims no rating in any accessible name', () => {
    const { container } = render(<Reviews />);
    expect(ariaText(container)).not.toMatch(/Rated \d/i);
  });

  it('gives every review card no stars unless that card carries its own verified rating', () => {
    // Each card previously drew five filled stars regardless of what the
    // reviewer actually gave. Stars per card are now driven by a `rating` field
    // that must be read off the profile; none has been entered, so none show.
    const { container } = render(<Reviews />);
    expect(largestIconRun(container)).toBeLessThan(4);
  });

  it('keeps the real review text and the review links intact', () => {
    // De-claiming the rating must not quietly remove the genuine content.
    const { container } = render(<Reviews />);
    expect(container.textContent).toContain('Hannah M.');
    expect(container.textContent).toContain('Islington, N1');
    expect(container.textContent).toMatch(/Read our Google reviews/i);
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => h === 'https://www.google.com/maps/place//data=!4m4!3m3!1s0x26aa7415b170a881:0xefae08882640d180!9m1!1b1')).toBe(true);
    expect(hrefs.some((h) => h.includes('g.page/r/'))).toBe(true);
  });
});

describe('once a rating is verified, the stars come back', () => {
  it('shows no star or score until the checked snapshot arrives', () => {
    const { container, rerender } = render(<GoogleBadge />);
    expect(container.querySelector('.lucide-star')).toBeNull();
    expect(container.textContent).not.toMatch(/\d/);
    vi.mocked(useGoogleRating).mockReturnValue(snapshot);
    rerender(<GoogleBadge />);
    expect(container.querySelector('.lucide-star')).toBeInTheDocument();
    expect(container).toHaveTextContent('4.6');
  });

  it('renders the verified value beside the star and in its accessible name', () => {
    vi.mocked(useGoogleRating).mockReturnValue(snapshot);
    const { container } = render(<GoogleBadge />);
    expect(container.querySelector('.lucide-star')).toBeInTheDocument();
    expect(container.querySelector('a')).toHaveAccessibleName(/4\.6 out of 5 on Google from 107 reviews/);
    expect(container.textContent).toContain(String(snapshot.value));
  });
});

describe('the Google trust card source', () => {
  it.each([null, snapshot])('provides the same source date as the main badge and a working review-profile link (%#)', rating => {
    vi.mocked(useGoogleRating).mockReturnValue(rating);
    render(<><GoogleBadge /><TrustBadges /></>);
    const link = screen.getByRole('link', { name: 'Read VVE Clean reviews on Google (opens in a new tab)' });
    expect(link).toHaveAttribute('href', screen.getByRole('link', { name: /Read our Google reviews|Read our reviews on Google/i }).getAttribute('href'));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const card = link.parentElement!;
    if (rating) {
      const date = within(card).getByText(/^(Checked|Updated) /);
      expect(screen.getAllByText(date.textContent!)).toHaveLength(2);
      expect(date.textContent).toMatch(/^Checked /);
      expect(card.textContent).toContain(`${rating.value.toFixed(1)} out of 5 on Google`);
    } else {
      expect(card.textContent).not.toMatch(/\d/);
      expect(within(card).queryByText(/^(Checked|Updated) /)).not.toBeInTheDocument();
    }
  });

  it.each([null, snapshot, { ...snapshot, count: 1 }])('pairs each displayed score with its checked review count (%#)', rating => {
    vi.mocked(useGoogleRating).mockReturnValue(rating);
    const { container } = render(<><GoogleBadge /><TrustBadges /><Reviews /></>);
    if (rating) {
      const { count } = rating;
      const countLabel = `${count.toLocaleString('en-GB')} ${count === 1 ? 'review' : 'reviews'}`;
      const badgeLinks = screen.getAllByRole('link', { name: /VVE Clean is rated/ });
      expect(badgeLinks).toHaveLength(2);
      for (const badge of badgeLinks) {
        expect(within(badge).getByText(countLabel)).toBeVisible();
        expect(badge).toHaveAccessibleName(expect.stringContaining(countLabel));
      }
      expect(screen.getByText(/out of 5 on Google from/)).toHaveTextContent(countLabel);
      expect(screen.getAllByText(rating.value.toFixed(1))).toHaveLength(2);
      expect(screen.getAllByText(/^Checked /)).toHaveLength(3);
    } else {
      expect(container.textContent).not.toMatch(/\d+\s+reviews?/i);
      expect(ariaText(container)).not.toMatch(/\d+\s+reviews?/i);
    }
  });
});


it('keeps reading reviews and writing a review as separate actions', () => {
  render(<Reviews />);
  expect(screen.getByRole('link', { name: 'Read our Google reviews' }))
    .toHaveAttribute('href', 'https://www.google.com/maps/place//data=!4m4!3m3!1s0x26aa7415b170a881:0xefae08882640d180!9m1!1b1');
  expect(screen.getByRole('link', { name: 'Leave us a review' }))
    .toHaveAttribute('href', 'https://g.page/r/CYDRQCaICK7vEAE/review');
});

describe('compact Google badge', () => {
  it.each([null, snapshot])('keeps a visible check date and complete accessible rating in the smaller layout (%#)', rating => {
    vi.mocked(useGoogleRating).mockReturnValue(rating);
    render(<GoogleBadge variant="compact" />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://www.google.com/maps/place//data=!4m4!3m3!1s0x26aa7415b170a881:0xefae08882640d180!9m1!1b1');
    expect(link).toHaveClass('min-h-[44px]', 'max-w-full');
    if (rating) {
      expect(screen.getByText(/^Checked /)).toBeVisible();
      expect(link).toHaveAccessibleName(expect.stringContaining('out of 5 on Google'));
      const count = within(link).getByText(/^[\d,]+ reviews?$/);
      expect(count).toBeVisible();
      expect(link).toHaveAccessibleName(expect.stringContaining(count.textContent!));
      expect(screen.getByText('Google Maps')).toHaveAttribute('translate', 'no');
    }
  });
});
