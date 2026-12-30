import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { WbFooter } from '../components/workbehind/WbChrome';
import Footer from '../components/Footer';
import AboutPage from '../pages/AboutPage';
import { assertCompanyDisclosure, PUBLIC_CONTACT_ADDRESS } from './companyDisclosure';

describe('Company information', () => {
  it.each([Footer, WbFooter])('links directly to the disclosure from the %s footer', FooterView => {
    render(<MemoryRouter><CookieConsentProvider><FooterView /></CookieConsentProvider></MemoryRouter>);
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Company details' })).toHaveAttribute('href', '/about#company-details');
    expect(footer.getByText(/your property in East and North London by appointment/)).toBeInTheDocument();
    expect(footer.getByText(/other London postcodes, ask us to check availability/)).toBeInTheDocument();
    expect(footer.getByText(/Contact address:/)).toHaveTextContent(PUBLIC_CONTACT_ADDRESS);
    expect(footer.getByText(/Contact address:/)).toHaveTextContent('No walk-ins');
    expect(footer.queryByText(/registered office/i)).not.toBeInTheDocument();
  });

  it('uses the approved public W2 contact address', () => {
    expect(PUBLIC_CONTACT_ADDRESS).toMatch(/London,? W2\s*\d[A-Z]{2}$/);
  });

  it('labels W2 as a contact address without publishing an unverified registration claim', () => {
    render(<MemoryRouter><CookieConsentProvider><AboutPage /></CookieConsentProvider></MemoryRouter>);
    const disclosure = screen.getByRole('region', { name: 'Company details' });
    expect(disclosure.id).toBe('company-details');
    expect(disclosure).toHaveTextContent(PUBLIC_CONTACT_ADDRESS);
    expect(disclosure).toHaveTextContent('VVE Limited trading as VVE Clean');
    expect(disclosure).toHaveTextContent('Registered in England and Wales, company number 17234391');
    expect(within(disclosure).getByRole('heading', { name: 'Contact address' })).toBeInTheDocument();
    expect(disclosure).not.toHaveTextContent(/registered office|preview only|awaiting verification/i);
  });

  it.each([
    { VERCEL_ENV: 'production' },
    { VERCEL_TARGET_ENV: 'production' },
    { VERCEL: '1' },
  ])('requires the approved contact address on production and unknown hosted targets', target => {
    expect(() => assertCompanyDisclosure(target)).not.toThrow();
    expect(() => assertCompanyDisclosure(target, null)).toThrow('Release blocked');
    expect(() => assertCompanyDisclosure(target, '  ')).toThrow('Release blocked');
    expect(() => assertCompanyDisclosure(target, 'Other contact, London W2 1AA')).toThrow('Release blocked');
  });

  it('permits isolated preview builds when there is no address', () => {
    expect(() => assertCompanyDisclosure({}, null)).not.toThrow();
    expect(() => assertCompanyDisclosure({ VERCEL: '1', VERCEL_ENV: 'preview' }, null)).not.toThrow();
  });
});
