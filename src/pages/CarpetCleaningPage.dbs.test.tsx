import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CarpetCleaningPage from './CarpetCleaningPage';
import SofaCleaningPage from './SofaCleaningPage';
import QuoteCalculator from '../components/QuoteCalculator';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { BookingProvider } from '../context/BookingContext';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }),
  });
});

function renderPage(node: React.ReactNode, path: string) {
  return render(<MemoryRouter initialEntries={[path]}><CookieConsentProvider>{node}</CookieConsentProvider></MemoryRouter>);
}

function renderCalc(mode: 'all-services' | 'carpet' | 'upholstery') {
  return render(<MemoryRouter><BookingProvider><QuoteCalculator mode={mode} /></BookingProvider></MemoryRouter>);
}

describe('service trust copy', () => {
  // Owner-confirmed on 8 Dec 2026: every cleaner who attends is DBS-checked.
  // Only the exact approved line may appear; any other DBS wording fails.
  const APPROVED_DBS_LINE = 'DBS-checked cleaners';

  it('shows only the approved DBS line on carpet and sofa pages', () => {
    const carpet = renderPage(<CarpetCleaningPage />, '/carpet-cleaning-london');
    expect(screen.getByText(APPROVED_DBS_LINE)).toBeInTheDocument();
    expect((carpet.container.textContent ?? '').split('DBS').length - 1).toBe(1);
    carpet.unmount();
    const sofa = renderPage(<SofaCleaningPage />, '/sofa-cleaning-london');
    expect(screen.getByText(APPROVED_DBS_LINE)).toBeInTheDocument();
    expect((sofa.container.textContent ?? '').split('DBS').length - 1).toBe(1);
  });

  it.each(['all-services', 'carpet', 'upholstery'] as const)('%s calculator uses service-neutral trust items', (mode) => {
    renderCalc(mode);
    for (const item of [
      '£5m public liability insurance',
      'DBS-checked cleaners',
      'Clear scope before work starts',
      'Published prices for standard services',
      'No payment to send a request',
      'Direct contact with VVE Clean',
    ]) expect(screen.getByText(item)).toBeInTheDocument();
    expect(screen.queryByText(/72hr re-clean guarantee/i)).not.toBeInTheDocument();
  });
});
