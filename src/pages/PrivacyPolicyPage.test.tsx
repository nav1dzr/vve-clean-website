import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import PrivacyPolicyPage from './PrivacyPolicyPage';
import { CookieConsentProvider } from '../context/CookieConsentContext';

function renderPage() {
  render(
    <MemoryRouter>
      <CookieConsentProvider>
        <PrivacyPolicyPage />
      </CookieConsentProvider>
    </MemoryRouter>,
  );
  return (document.body.textContent || '').replace(/\s+/g, ' ');
}

describe('PrivacyPolicyPage — cookies and Google Consent Mode', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('explains essential storage and lists what it covers', () => {
    const text = renderPage();
    expect(text).toMatch(/Essential storage \(always on\)/);
    expect(text).toMatch(/remembering your quote and booking selections/i);
    // The discount code stays essential: the visitor scanned a leaflet asking
    // us to apply it, so storing it is delivering what they requested.
    expect(text).toMatch(/remembering a discount code you have asked us to apply/i);
  });

  it('does not classify campaign measurement as essential storage', () => {
    // It previously said essential storage covered "remembering which leaflet
    // or advert brought you to the site". Recording which advert brought
    // someone is measurement done for us, not a service asked for by them —
    // calling it always-on essential storage misdescribed what the site does.
    const text = renderPage();
    const essential = text.split(/Essential storage \(always on\)/)[1]
      ?.split(/Analytics storage \(optional\)/)[0] ?? '';

    expect(essential).toBeTruthy();
    expect(essential).not.toMatch(/advert brought you|advertising campaign|which advert/i);
    expect(essential).not.toMatch(/utm|gclid/i);
    expect(essential).toMatch(/None of this is used for advertising or measurement/i);
  });

  it('describes campaign attribution under advertising, and says what refusing costs', () => {
    const text = renderPage();
    const advertising = text.split(/Advertising storage \(optional\)/)[1]
      ?.split(/Google Consent Mode/)[0] ?? '';

    expect(advertising).toMatch(/how you reached our site/i);
    expect(advertising).toMatch(/switched off until you agree to it/i);
    // Withdrawal has to distinguish data that is still in this browser from
    // measurement already attached to a submitted request.
    expect(advertising).toMatch(/clear the advertising attribution stored in that browser/i);
    expect(advertising).toMatch(/contact us and quote the booking reference/i);
    expect(text).toMatch(/withdraw advertising measurement consent for that enquiry and any booking/i);
    expect(text).toMatch(/even if you have no booking reference/i);
    expect(advertising).toMatch(/discount you were promised continue to work/i);
    // And it must be clear nothing is transmitted while merely browsing.
    expect(advertising).toMatch(/attached to a booking request or contact enquiry when you submit it/i);
    expect(advertising).toMatch(/not sent separately while you are simply browsing/i);
  });

  it('explains analytics storage is optional and off by default', () => {
    const text = renderPage();
    expect(text).toMatch(/Analytics storage \(optional\)/);
    expect(text).toMatch(/switched off until you agree to it/i);
  });

  it('explains advertising storage is optional and off by default', () => {
    const text = renderPage();
    expect(text).toMatch(/Advertising storage \(optional\)/);
  });

  it('explains Google Consent Mode in plain English, including that the tag is not duplicated to bypass a rejection', () => {
    const text = renderPage();
    expect(text).toMatch(/Google Consent Mode/);
    expect(text).toMatch(/no cookies, no storage/i);
    expect(text).toMatch(/do not separately load or duplicate Google's tracking tag/i);
  });

  it('explains how to change the choice, and links to the reopenable cookie settings', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole('heading', { name: 'How to change your choice' })).toBeInTheDocument();

    // Two controls on this page can reopen settings: the footer's "Cookie
    // settings" button and the inline link inside the cookies section text —
    // exact-match the footer one (capital C) to avoid ambiguity.
    await user.click(screen.getByRole('button', { name: 'Cookie settings' }));
    expect(screen.getByRole('dialog', { name: /cookie settings/i })).toBeInTheDocument();
  });

  it('dates the policy update and explains the saved-basket duration without changing consent settings', () => {
    const text = renderPage();
    expect(text).toContain('Last updated: 23 December 2026');
    expect(text).toMatch(/available to restore for 14 days after its last update/i);
    expect(text).toMatch(/without contact details or payment information/i);
  });
});
