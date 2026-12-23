import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOOGLE_READ_REVIEWS_LINK } from './GoogleBrand';
import GoogleBadge from './GoogleBadge';
import TrustBadges from './TrustBadges';

const surfaces = (
  <>
    <GoogleBadge />
    <GoogleBadge variant="compact" />
    <GoogleBadge variant="score" />
    <GoogleBadge variant="inline" />
    <TrustBadges />
  </>
);

afterEach(() => vi.unstubAllGlobals());

describe('Google reviews on a fresh visit', () => {
  it('prerenders only the public links, without baking review numbers into HTML', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(surfaces);
    const links = page.querySelectorAll('a');
    expect(links).toHaveLength(5);
    for (const link of links) {
      expect(link).toHaveAttribute('href', GOOGLE_READ_REVIEWS_LINK);
      expect(link).not.toHaveAccessibleName(/\d/);
    }
    expect(page).not.toHaveTextContent(/\d+ reviews?|out of 5|Updated |Checked /);
  });

  it('upgrades all five surfaces from one response and preserves their direct review links', async () => {
    const rating = { value: 4.6, count: 107, live: true, verifiedOn: new Date().toISOString() };
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rating }) });
    vi.stubGlobal('fetch', request);
    render(surfaces);
    expect(screen.queryByText(/\d+ reviews?/)).not.toBeInTheDocument();
    const badges = await screen.findAllByRole('link', { name: /4\.6 out of 5 on Google from 107 reviews/ });
    expect(badges).toHaveLength(4);
    for (const badge of badges) {
      expect(badge).toHaveAttribute('href', GOOGLE_READ_REVIEWS_LINK);
      expect(within(badge).getByText('107 reviews')).toBeVisible();
      expect(within(badge).getByText('Google Maps')).toHaveAttribute('translate', 'no');
      expect(badge).toHaveTextContent(/Checked /);
    }
    expect(screen.getByText(/4\.6 out of 5 on Google from 107 reviews/)).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
