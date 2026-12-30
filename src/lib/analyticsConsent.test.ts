import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialiseOptionalAnalytics, trackPhoneClick, trackWhatsAppClick } from './analytics';
import { applyConsentToGtag, saveConsent, CONSENT_STORAGE_KEY } from './consent';

const id = 'G-TEST1234';
const tag = vi.fn();
const setChoice = (analytics: boolean, advertising: boolean) => {
  const choice = { analytics, advertising };
  saveConsent(choice, 'custom');
  applyConsentToGtag(choice);
  initialiseOptionalAnalytics();
};
const events = () => tag.mock.calls.filter(call => call[0] === 'event').map(call => call[1]);
const configs = () => tag.mock.calls.filter(call => call[0] === 'config');
const disabled = () => Reflect.get(window, 'ga-disable-' + id);

beforeEach(() => {
  tag.mockClear();
  vi.stubGlobal('window', { location: new URL('https://www.vveclean.co.uk/'), gtag: tag });
  vi.stubEnv('VITE_GA4_MEASUREMENT_ID', id);
});
afterEach(() => {
  localStorage.removeItem(CONSENT_STORAGE_KEY);
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});

describe('one page-view source and independent category choices', () => {
  it('initialises once, blocks tracking on withdrawal and never replays missed interactions', () => {
    initialiseOptionalAnalytics();
    trackWhatsAppClick('footer');
    setChoice(false, false);
    trackWhatsAppClick('footer');
    expect(configs()).toEqual([]);
    expect(events()).toEqual([]);
    expect(disabled()).toBe(true);
    setChoice(true, false);
    initialiseOptionalAnalytics();
    trackWhatsAppClick('footer');
    expect(events()).toEqual(['whatsapp_contact']);
    expect(tag.mock.calls[tag.mock.calls.length - 1][2]).toMatchObject({ send_to: id });
    setChoice(false, true);
    expect(disabled()).toBe(true);
    trackWhatsAppClick('header');
    expect(events()).toEqual(['whatsapp_contact', 'conversion']);
    setChoice(true, true);
    expect(disabled()).toBe(false);
    expect(configs()).toEqual([['config', id, { send_page_view: true }]]);
    expect(events()).not.toContain('page_view');
    // If writing the withdrawal fails, the previous grant still exists on disk.
    applyConsentToGtag({ analytics: false, advertising: false });
    initialiseOptionalAnalytics();
    trackPhoneClick('header');
    trackWhatsAppClick('footer');
    expect(disabled()).toBe(true);
    expect(events()).toEqual(['whatsapp_contact', 'conversion']);
  });
});
