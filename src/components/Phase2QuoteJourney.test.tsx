import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BookingProvider } from '../context/BookingContext';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { clearQuoteBasket, readQuoteBasket } from '../lib/quoteBasket';
import { readStoredBookingSelection } from '../lib/bookingHandoff';
import BookingPage from '../pages/BookingPage';
import QuoteCalculator from './QuoteCalculator';
import { WbDock } from './workbehind/WbChrome';

function openCarpetPage() {
  return render(
    <MemoryRouter initialEntries={['/carpet-cleaning-london#quote']}>
      <CookieConsentProvider>
        <BookingProvider>
          <Routes>
            <Route path="/carpet-cleaning-london" element={<>
              <QuoteCalculator mode="carpet" aboveFold />
              <WbDock quoteHref="#quote" />
            </>} />
            <Route path="/booking" element={<BookingPage />} />
          </Routes>
        </BookingProvider>
      </CookieConsentProvider>
    </MemoryRouter>,
  );
}

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const add = (item: string) => tap(`Increase ${item} quantity`);
const dock = () => within(screen.getByRole('region', { name: 'Quick actions' }));
const draft = (link: HTMLElement) => new URL(link.getAttribute('href')!).searchParams.get('text') ?? '';
const quoteDraft = () => draft(dock().getByRole('link', { name: /WhatsApp/i }));
const bookingDraft = () => draft(screen.getByRole('link', { name: /^WhatsApp us/i }));

function mixItems() {
  add('Bedroom');
  tap('Yes');
  add('3-seater sofa');
}

function heavyBasket() {
  mixItems();
  add('Hallway');
  tap(/Heavy stains/i);
}

describe('Carpet and sofa prices across the mobile quote, saved basket and booking', () => {
  beforeEach(() => {
    clearQuoteBasket();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    });
  });

  it('restores quantities and makes the estimated nature of the heavy price visible on the sticky action', () => {
    const page = openCarpetPage();
    heavyBasket();
    expect(readQuoteBasket()?.config).toMatchObject({
      carpetCounts: { bedroom: 1, hallway: 1, sofa_3: 1 },
      carpetCondition: 'heavy',
    });
    page.unmount();
    openCarpetPage();
    const action = dock().getByRole('button', { name: /Request a time/i });
    expect(action).toHaveTextContent('£194');
    expect(action).toHaveTextContent(/est\.|estimate|approx|[~≈]/i);
    tap(/Normal/i);
    expect(action).toHaveTextContent('£160');
    expect(action).not.toHaveTextContent(/est\.|estimate|approx|[~≈]/i);
  });

  it('explains the mixed price before the booking handoff in the WhatsApp draft', () => {
    openCarpetPage();
    heavyBasket();
    const text = quoteDraft();
    // £50 bedroom + £95 sofa + £25 hall, then 20% heavy, then the three-item saving.
    for (const amount of [170, 34, 10, 194]) {
      expect(text).toMatch(new RegExp('£' + amount + '(?!\\d)'));
    }
  });

  it('carries the same bundle saving and final estimate into booking and its WhatsApp draft', () => {
    openCarpetPage();
    heavyBasket();
    fireEvent.click(dock().getByRole('button', { name: /Request a time/i }));
    expect(readStoredBookingSelection()).toMatchObject({
      price: 194, standardPrice: 204, discountAmount: 10, offerCode: 'BUNDLE',
      quoteConfig: { carpetCondition: 'heavy', carpetCounts: { bedroom: 1, hallway: 1, sofa_3: 1 } },
    });
    const text = bookingDraft();
    expect(text).toMatch(/£10(?!\d)/);
    expect(text).toContain('£194');
    expect(text).toMatch(/estimate/i);
    expect(text).toMatch(/3-seater sofa/i);
  });

  it.each([
    { start: 100, hall: true, edited: 140 },
    { start: 85, hall: false, edited: 120 },
  ])('retains leaflet eligibility when editing a £$start carpet quote from booking', ({ start, hall, edited }) => {
    render(
      <MemoryRouter initialEntries={['/leaflet']}>
        <CookieConsentProvider>
          <BookingProvider>
            <Routes>
              <Route path="/leaflet" element={<QuoteCalculator promoCode="LEAFLET20" aboveFold />} />
              <Route path="/booking" element={<BookingPage />} />
            </Routes>
          </BookingProvider>
        </CookieConsentProvider>
      </MemoryRouter>,
    );
    add('Bedroom');
    add('Bedroom');
    if (hall) add('Hallway');
    const requestTime = () => fireEvent.click(screen.getAllByRole('button', { name: /Request a time/i })[0]);
    requestTime();
    // At the £85 minimum the leaflet code lives only in the quote config.
    expect(readStoredBookingSelection()).toMatchObject({ price: start, quoteConfig: { promoCode: 'LEAFLET20' } });
    if (!hall) expect(readStoredBookingSelection()?.offerCode).toBeUndefined();
    tap('Change service');
    add('Bedroom');
    requestTime();
    expect(readStoredBookingSelection()).toMatchObject({ price: edited, offerCode: 'LEAFLET20' });
    expect(bookingDraft()).toContain('£' + edited);
  });

  it.each(['rug', 'delicate'])('keeps all items in a %s photo assessment draft without offering a fixed price', type => {
    openCarpetPage();
    mixItems();
    add('Bedroom');
    if (type === 'rug') add('Rug');
    else tap(/Delicate/i);
    const text = quoteDraft();
    expect(text).toMatch(/3-seater sofa/i);
    expect(text).toMatch(/(?:2\s*[×x]\s*Bedroom|Bedroom\s*[×x]\s*2)/i);
    expect(text).toMatch(type === 'rug' ? /rug/i : /delicate/i);
    expect(text).not.toContain('£');
    expect(dock().queryByRole('button', { name: /Request a time/i })).not.toBeInTheDocument();
  });
});
