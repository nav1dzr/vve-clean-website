import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { WbFooter } from '../components/workbehind/WbChrome';
import Footer from '../components/Footer';
import AboutPage from '../pages/AboutPage';
import { assertCompanyDisclosure, PUBLIC_CONTACT_ADDRESS, PUBLIC_REGISTERED_OFFICE } from './companyDisclosure';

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

  it('keeps the public W2 contact address separate from the production registration check', () => {
    expect(PUBLIC_CONTACT_ADDRESS).toMatch(/London,? W2\s*\d[A-Z]{2}$/);
    if (PUBLIC_REGISTERED_OFFICE === null) {
      expect(() => assertCompanyDisclosure({ VERCEL_ENV: 'production' })).toThrow('Release blocked');
    }
  });

  it('provides a single registered office slot and clearly marks unapproved local previews', () => {
    render(<MemoryRouter><CookieConsentProvider><AboutPage /></CookieConsentProvider></MemoryRouter>);
    const disclosure = screen.getByRole('region', { name: 'Company details' });
    expect(disclosure.id).toBe('company-details');
    expect(disclosure).toHaveTextContent(PUBLIC_CONTACT_ADDRESS);
    expect(disclosure).toHaveTextContent('VVE Limited trading as VVE Clean');
    expect(disclosure).toHaveTextContent('Registered in England and Wales, company number 17234391');
    if (PUBLIC_REGISTERED_OFFICE) {
      expect(disclosure).toHaveTextContent(PUBLIC_REGISTERED_OFFICE);
      expect(disclosure).not.toHaveTextContent('Preview only');
    } else {
      expect(disclosure).toHaveTextContent('Preview only.');
      expect(disclosure).toHaveTextContent('awaiting verification before publication');
    }
  });

  it.each([
    { VERCEL_ENV: 'production' },
    { VERCEL_TARGET_ENV: 'production' },
    { VERCEL: '1' },
  ])('blocks a production or ambiguous hosted build with no authorised office', target => {
    expect(() => assertCompanyDisclosure(target, null)).toThrow('Release blocked');
    expect(() => assertCompanyDisclosure(target, '  ')).toThrow('Release blocked');
  });

  it('permits isolated preview builds when there is no address', () => {
    expect(() => assertCompanyDisclosure({}, null)).not.toThrow();
    expect(() => assertCompanyDisclosure({ VERCEL: '1', VERCEL_ENV: 'preview' }, null)).not.toThrow();
  });
});
