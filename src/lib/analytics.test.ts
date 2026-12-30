import { saveConsent, ACCEPT_ALL_CATEGORIES, CONSENT_STORAGE_KEY } from './consent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  trackBookingInitiated,
  trackBookingRequestSubmitted,
  trackContactFormSubmitted,
  trackPhoneClick,
  trackWhatsAppClick,
  trackQuoteStarted,
  trackQuoteCalculated,
  trackQuoteStepCompleted,
} from './analytics';

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };
beforeEach(() => {
  saveConsent(ACCEPT_ALL_CATEGORIES, 'accepted_all');
  vi.stubGlobal('window', { location: new URL('https://www.vveclean.co.uk/') });
});

afterEach(() => {
  localStorage.removeItem(CONSENT_STORAGE_KEY);
  delete (window as GtagWindow).gtag;
  vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe('Google Ads analytics events', () => {
  it('keeps phone clicks as a generic event', () => {
    const gtag = vi.fn();
    (window as GtagWindow).gtag = gtag;

    trackPhoneClick('header');

    expect(gtag).toHaveBeenCalledOnce();
    expect(gtag).toHaveBeenCalledWith('event', 'phone_contact', {
      event_category: 'engagement',
      event_label: 'header',
    });
  });

  it('sends booking starts to the dedicated secondary conversion action', () => {
    const gtag = vi.fn();
    (window as GtagWindow).gtag = gtag;

    trackBookingInitiated('Carpet cleaning');

    expect(gtag).toHaveBeenNthCalledWith(1, 'event', 'booking_initiated', {
      event_category: 'funnel',
      event_label: 'Carpet cleaning',
    });
    expect(gtag).toHaveBeenNthCalledWith(2, 'event', 'conversion', {
      send_to: 'AW-18214693277/cmLZCIm-6eEcEJ3TuO1D',
      event_label: 'Carpet cleaning',
    });
  });

  it('records the browser response separately from the canonical server event', () => {
    const gtag = vi.fn();
    (window as GtagWindow).gtag = gtag;

    trackBookingRequestSubmitted('Window cleaning', '11111111-1111-4111-8111-111111111111');

    expect(gtag).toHaveBeenCalledOnce();
    expect(gtag).toHaveBeenCalledWith('event', 'booking_request_response_received', {
      event_category: 'diagnostic',
      event_label: 'Window cleaning',
      transaction_id: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('sends WhatsApp contacts to the dedicated secondary conversion action', () => {
    const gtag = vi.fn();
    (window as GtagWindow).gtag = gtag;

    trackWhatsAppClick('sticky-mobile-cta');

    expect(gtag).toHaveBeenNthCalledWith(2, 'event', 'conversion', {
      send_to: 'AW-18214693277/zzetCIy-6eEcEJ3TuO1D',
      event_label: 'sticky-mobile-cta',
    });
  });
  it('does not report a successful booking request without the server UUID', () => {
    const gtag = vi.fn(); (window as GtagWindow).gtag = gtag;
    trackBookingRequestSubmitted('Carpet cleaning');
    expect(gtag).not.toHaveBeenCalled();
  });

  it('sends successful contact forms to the dedicated secondary conversion action', () => {
    const gtag = vi.fn();
    (window as GtagWindow).gtag = gtag;

    trackContactFormSubmitted();

    expect(gtag).toHaveBeenNthCalledWith(2, 'event', 'conversion', {
      send_to: 'AW-18214693277/XA4UCI--6eEcEJ3TuO1D',
    });
  });

  it('does nothing safely when gtag is unavailable', () => {
    expect(() => trackBookingInitiated('Carpet cleaning')).not.toThrow();
  });
  it('never forwards customer details or private tokens as conversion identifiers', () => {
    const gtag = vi.fn(); (window as GtagWindow).gtag = gtag;
    for (const id of ['customer@example.com', 'N1SAM140926', '------------------------------------', 'private-management-token']) {
      trackBookingRequestSubmitted('Carpet cleaning', id); trackContactFormSubmitted(id);
    }
    expect(gtag).not.toHaveBeenCalled();
  });
  it('deduplicates saved requests without a second direct Ads conversion', () => {
    const gtag = vi.fn(); (window as GtagWindow).gtag = gtag;
    vi.stubEnv('VITE_GOOGLE_ADS_REQUEST_CONVERSION_LABEL', 'AW-18214693277/testActualLabel');
    const id = '8f761dbb-8c42-4e26-95ba-e12c151277d6';
    trackBookingRequestSubmitted('Carpet cleaning', id); trackBookingRequestSubmitted('Carpet cleaning', id);
    expect(gtag).toHaveBeenCalledOnce();
    expect(gtag).toHaveBeenLastCalledWith('event', 'booking_request_response_received', {
      event_category: 'diagnostic',
      event_label: 'Carpet cleaning',
      transaction_id: id,
    });
  });
  it.each(['https://www.vveclean.co.uk/Manage-Booking?token=secret', 'https://www.vveclean.co.uk/%6danage-booking?token=secret', 'http://localhost:5173/', 'http://127.0.0.1:4173/', 'https://vve-clean-preview.vercel.app/'])(
    'does not measure private or preview URLs: %s', url => {
      vi.stubGlobal('window', { location: new URL(url), gtag: vi.fn() });
      trackPhoneClick('header'); trackBookingRequestSubmitted('Carpet cleaning'); trackContactFormSubmitted();
      trackQuoteStarted('carpet_upholstery'); trackQuoteCalculated('carpet_upholstery', 8500); trackQuoteStepCompleted('end_of_tenancy', 1);
      expect((window as GtagWindow).gtag).not.toHaveBeenCalled();
    },
  );
  it('does not throw if an analytics provider fails after the enquiry was saved', () => {
    (window as GtagWindow).gtag = () => { throw new Error('provider unavailable'); };
    expect(() => trackContactFormSubmitted()).not.toThrow();
  });
  it('withholds arbitrary service text and tolerates a throwing tag accessor', () => {
    const tag = vi.fn();
    (window as GtagWindow).gtag = tag;
    trackBookingRequestSubmitted('example@example.test', 'd26ec694-eb74-4b69-a9dd-98055f00c116');
    expect(tag).toHaveBeenCalledWith('event', 'booking_request_response_received', expect.objectContaining({ event_label: 'other' }));
    Object.defineProperty(window, 'gtag', { configurable: true, get() { throw Error('blocked'); } });
    expect(() => trackContactFormSubmitted()).not.toThrow();
  });
  it('allowlists quote service/step values and sends no arbitrary fields or Ads labels', () => {
    const gtag = vi.fn(); (window as GtagWindow).gtag = gtag;
    // @ts-expect-error runtime boundary must reject arbitrary customer data too.
    trackQuoteStarted('customer@example.com');
    // @ts-expect-error invalid runtime service identifier.
    trackQuoteCalculated('N1TEST', 8500);
    trackQuoteStepCompleted('carpet_upholstery', 2);
    trackQuoteStepCompleted('end_of_tenancy', 5);
    expect(gtag).not.toHaveBeenCalled();
    trackQuoteStarted('end_of_tenancy');
    trackQuoteCalculated('end_of_tenancy', 27900);
    trackQuoteStepCompleted('end_of_tenancy', 4);
    expect(gtag.mock.calls.map((c) => c[1])).toEqual(['quote_started', 'quote_calculated', 'step_completed']);
    expect(gtag.mock.calls[1][2]).toEqual({ event_category: 'funnel', service_type: 'end_of_tenancy', quoted_total: 279, currency: 'GBP' });
  });
});
