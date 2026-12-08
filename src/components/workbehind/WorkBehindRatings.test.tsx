import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import WorkBehindHomePage from '../../pages/WorkBehindHomePage';
import WorkBehindMoveInPage from '../../pages/WorkBehindMoveInPage';
import { CookieConsentProvider } from '../../context/CookieConsentContext';
import { useGoogleRating } from '../../hooks/useGoogleRating';
import { GOOGLE_READ_REVIEWS_LINK } from '../GoogleBrand';
import { CarpetOpening } from './CarpetOpening';
import { EotOpening } from './EotOpenings';
import { SofaOpening } from './SofaOpenings';

vi.mock('../../hooks/useGoogleRating', () => ({ useGoogleRating: vi.fn() }));

const pages = [
  ['Homepage', <WorkBehindHomePage />, 2],
  ['Move-in', <WorkBehindMoveInPage />, 1],
  ['Carpet', <CarpetOpening />, 1],
  ['Sofa', <SofaOpening />, 1],
  ['End of tenancy', <EotOpening included={[]} />, 1],
] as const;

function renderPage(page: React.ReactElement) {
  const html = renderToStaticMarkup(
    <StaticRouter location="/"><CookieConsentProvider>{page}</CookieConsentProvider></StaticRouter>,
  );
  const container = document.createElement('div');
  container.innerHTML = html;
  return container;
}

describe('Work Behind review links', () => {
  beforeEach(() => {
    vi.mocked(useGoogleRating).mockReturnValue({ value: 4.8, count: 71, verifiedOn: '2026-12-01' });
  });

  it.each(pages)('%s uses the same dated rating and count at each decision point', (_name, page, expected) => {
    const ratings = renderPage(page).querySelectorAll<HTMLAnchorElement>('.wb-rating');
    expect(ratings).toHaveLength(expected);
    for (const link of ratings) {
      expect(link).toHaveAttribute('href', GOOGLE_READ_REVIEWS_LINK);
      expect(within(link).getByText('71 reviews')).toBeTruthy();
      expect(within(link).getByText('Google Maps')).toHaveAttribute('translate', 'no');
      expect(link).toHaveTextContent('4.8');
      expect(link).toHaveTextContent('Checked 1 Dec 2026');
      expect(link).toHaveAccessibleName(/4\.8 out of 5 on Google from 71 reviews/);
    }
  });

  it('keeps the direct review links without numeric claims when no rating is available', () => {
    vi.mocked(useGoogleRating).mockReturnValue(null);
    const ratings = renderPage(<WorkBehindHomePage />).querySelectorAll('.wb-rating');
    expect(ratings).toHaveLength(2);
    for (const link of ratings) {
      expect(link).toHaveAttribute('href', GOOGLE_READ_REVIEWS_LINK);
      expect(link).toHaveTextContent(/^Read our reviews on Google$/);
    }
  });
});
