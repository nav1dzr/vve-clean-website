import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { priceBookingRequest } from '../../shared/requestPricing.js';
import { BookingProvider } from '../context/BookingContext';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { clearQuoteBasket, readQuoteBasket } from '../lib/quoteBasket';
import { readStoredBookingSelection } from '../lib/bookingHandoff';
import BookingPage from '../pages/BookingPage';
import LeafletPage from '../pages/LeafletPage';
import QuickQuote from './workbehind/QuickQuote';
import { WbDock } from './workbehind/WbChrome';

function open(path: string) {
  window.history.replaceState({}, '', path);
  return render(<BrowserRouter><CookieConsentProvider>
    <Routes>
      <Route path="/leaflet" element={<LeafletPage />} />
      <Route path="/" element={<BookingProvider><QuickQuote /><WbDock quoteHref="#quote" /></BookingProvider>} />
      <Route path="/booking" element={<BookingPage />} />
    </Routes>
  </CookieConsentProvider></BrowserRouter>);
}

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const add = (item: string) => tap(`Increase ${item} quantity`);
const dock = () => within(screen.getByRole('region', { name: 'Quick actions' }));
const request = () => dock().getByRole('button', { name: /Request a time/ });
const message = (link: HTMLElement) => new URL(link.getAttribute('href')!).searchParams.get('text');
const quoteMessage = () => message(dock().getByRole('link', { name: 'WhatsApp' }));

function buildQuote() {
  add('Bedroom');
  add('Bedroom');
  add('Hallway');
}

function leafletToHome() {
  const leaflet = open('/leaflet');
  buildQuote();
  const header = within(screen.getByRole('banner'));
  expect(message(header.getByRole('link', { name: 'Need help? Chat on WhatsApp' }))).toContain('Estimated Total: £100');
  // The logo is a document link. Remount at its destination with only browser storage.
  const home = header.getByRole('link', { name: 'VVE Clean home' }).getAttribute('href')!;
  expect(home).toBe('/');
  leaflet.unmount();
  return open(home);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearQuoteBasket();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Leaflet offer on a resumed quote', () => {
  it('keeps one saving through the logo, booking, Back to quote, edits and reload', () => {
    const page = leafletToHome();
    expect(request()).toHaveTextContent('£100');
    expect(quoteMessage()).toContain('Leaflet offer (20% off): −£25');
    expect(quoteMessage()).not.toContain('bundle');
    expect(readQuoteBasket()?.config).toMatchObject({ promoCode: 'LEAFLET20' });
    fireEvent.click(request());
    expect(readStoredBookingSelection()).toMatchObject({
      price: 100, offerCode: 'LEAFLET20', standardPrice: 125, discountAmount: 25, discountPercent: 20,
    });
    const bookingMessage = message(screen.getByRole('link', { name: /^WhatsApp us/ }));
    expect(bookingMessage).toContain('Leaflet discount 20%: −£25');
    expect(bookingMessage).toContain('Estimated total: £100');
    const back = screen.getByRole('link', { name: 'Back to quote' });
    expect(back).toHaveAttribute('href', '/#quote');
    fireEvent.click(back);
    expect(request()).toHaveTextContent('£100');
    tap('Decrease Hallway quantity');
    expect(request()).toHaveTextContent('£85');
    expect(quoteMessage()).toContain('Subtotal before minimum: £80');
    expect(quoteMessage()).not.toContain('−£');
    expect(readQuoteBasket()).toMatchObject({ href: '/#quote', config: { promoCode: 'LEAFLET20' } });
    page.unmount();
    open('/#quote');
    expect(request()).toHaveTextContent('£85');
    add('Hallway');
    expect(request()).toHaveTextContent('£100');
  });

  it('uses the same offer and amount in the request and authoritative server calculation', async () => {
    leafletToHome();
    fireEvent.click(request());
    const send = vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ok: true, bookingRef: 'TEST', total: 100 })));
    const field = (name: RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    field(/full name/i, 'Jane Smith');
    field(/^address/i, '12 High Street');
    field(/postcode/i, 'E8 1AA');
    field(/phone number/i, '07700900000');
    field(/email address/i, 'jane@example.com');
    field(/preferred date/i, new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    field(/preferred arrival window/i, 'Flexible');
    fireEvent.click(screen.getAllByRole('button', { name: 'Yes' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'No' })[1]);
    tap('Send request — no payment');
    await waitFor(() => expect(send).toHaveBeenCalledOnce());
    const body = JSON.parse(String(send.mock.calls[0][1]?.body));
    const expected = { offer_code: 'LEAFLET20', standard_total: 125, discount_amount: 25, final_total_after_discount: 100 };
    expect(body).toMatchObject({ ...expected, price: 100 });
    expect(priceBookingRequest(body.quoteConfig, body.offer_code)).toMatchObject({ ...expected, total: 100 });
    expect(priceBookingRequest({ ...body.quoteConfig, parkingAvailable: 'no' }, body.offer_code))
      .toMatchObject({ total: 115, standard_total: 140, discount_amount: 25 });
  });

  it.each(['emptying', 'replacing'])('starts a regular carpet quote after %s a leaflet basket', action => {
    leafletToHome();
    if (action === 'emptying') {
      tap('Decrease Hallway quantity');
      tap('Decrease Bedroom quantity');
      tap('Decrease Bedroom quantity');
      expect(readQuoteBasket()).toBeNull();
    } else {
      tap('Change service');
      tap(/^Carpets/);
    }
    buildQuote();
    expect(request()).toHaveTextContent('£115');
    expect(quoteMessage()).toContain('Same-visit bundle saving: −£10');
    expect(quoteMessage()).not.toContain('Leaflet');
    expect(readQuoteBasket()?.config).not.toHaveProperty('promoCode');
  });

  it('retains the offer applied on /leaflet to an existing quote without needing another edit', () => {
    const home = open('/');
    tap(/^Carpets/);
    buildQuote();
    expect(request()).toHaveTextContent('£115');
    home.unmount();
    const leaflet = open('/leaflet');
    const help = within(screen.getByRole('banner')).getByRole('link', { name: 'Need help? Chat on WhatsApp' });
    expect(message(help)).toContain('Estimated Total: £100');
    leaflet.unmount();
    open('/');
    expect(request()).toHaveTextContent('£100');
  });

  it('edits the booking even without a local basket, and drops the code on a replacement service', () => {
    leafletToHome();
    fireEvent.click(request());
    localStorage.removeItem('vve_quote_basket_v1');
    tap('Change service');
    add('Bedroom');
    fireEvent.click(screen.getAllByRole('button', { name: /Request a time/ })[0]);
    expect(readStoredBookingSelection()).toMatchObject({ price: 140, offerCode: 'LEAFLET20' });
    tap('Change service');
    tap('Move-in deep clean');
    tap('1 Bed');
    expect(readQuoteBasket()?.config).toMatchObject({ deepService: 'move_in' });
    expect(readQuoteBasket()?.config).not.toHaveProperty('promoCode');
    tap('Carpet & upholstery');
    buildQuote();
    fireEvent.click(screen.getAllByRole('button', { name: /Request a time/ })[0]);
    expect(readStoredBookingSelection()).toMatchObject({ price: 115, offerCode: 'BUNDLE' });
    expect(readStoredBookingSelection()?.quoteConfig?.promoCode).toBeUndefined();
  });

  it.each([
    ['/leaflet#quote', undefined, '£100'],
    ['/leaflet#quote', 'OTHER', '£115'],
    ['/#quote', undefined, '£115'],
  ])('restores older baskets at %s with code %s independently of attribution', (href, promoCode, expected) => {
    localStorage.setItem('vve_offer_code', 'LEAFLET20');
    localStorage.setItem('vve_quote_basket_v1', JSON.stringify({
      version: 1, kind: 'standard', label: 'Carpet & upholstery', href, savedAt: Date.now(),
      config: { service: 'deep', deepService: 'carpet_upholstery', carpetCounts: { bedroom: 2, hallway: 1 }, promoCode },
    }));
    open('/');
    expect(request()).toHaveTextContent(expected);
  });
});
