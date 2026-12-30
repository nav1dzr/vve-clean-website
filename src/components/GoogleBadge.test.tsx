import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ratingHandler from '../../api/google-rating.js';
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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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

  it('upgrades all five surfaces through one call to the configured handler and a simulated Places provider', async () => {
    vi.stubEnv('GOOGLE_RATING_ENABLED', 'true');
    vi.stubEnv('GOOGLE_PLACES_API_KEY', 'test-server-key');
    vi.stubEnv('GOOGLE_PLACES_PLACE_ID', 'ChIJtestplace123');
    const provider = 'https://places.googleapis.com/v1/places/ChIJtestplace123';
    const request = vi.fn(async (url: string) => {
      if (url === provider) {
        return Response.json({ rating: 4.6, userRatingCount: 107, attributions: [], reviews: ['private'] });
      }
      if (url !== '/api/google-rating') throw new Error('Unexpected request');
      const response = { writeHead: vi.fn(), end: vi.fn() };
      await ratingHandler({ method: 'GET' }, response);
      const [status, headers] = response.writeHead.mock.calls[0];
      const [body] = response.end.mock.calls[0];
      expect(body).not.toMatch(/private|test-server-key/);
      return new Response(body, { status, headers });
    });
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
    expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/google-rating', provider]);
  });
});
