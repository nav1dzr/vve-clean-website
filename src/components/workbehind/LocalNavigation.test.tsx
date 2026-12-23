import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, StaticRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CookieConsentProvider } from '../../context/CookieConsentContext';
import { AREAS } from '../../data/areas';
import { COVERAGE_POSTCODES } from '../../data/pricing';
import WorkBehindHomePage from '../../pages/WorkBehindHomePage';
import styles from '../../styles/work-behind.css?raw';
import { WbHeader } from './WbChrome';

describe('London navigation', () => {
  it('keeps the open phone menu visible when the desktop navigation is hidden', () => {
    // Include the actual CSS. The regression left every link mounted but invisible.
    render(<MemoryRouter>
      <style>{styles}</style>
      <WbHeader ctaHref="#enquiry" ctaLabel="Send an enquiry" />
    </MemoryRouter>);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    for (const name of ['Services', 'Prices', 'Our work', 'Commercial', 'Contact', 'Where we work', 'Send an enquiry']) {
      expect(within(panel).getByRole('link', { name })).toBeVisible();
    }
    expect(within(panel).getByRole('link', { name: 'Send an enquiry' })).toHaveAttribute('href', '/#enquiry');
    const link = within(panel).getByRole('link', { name: 'Where we work' });
    expect(link).toHaveAttribute('href', '/#areas');
    fireEvent.click(link);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).not.toBeInTheDocument();
  });

  it('restores focus on Escape and dismisses on outside interaction', () => {
    render(<MemoryRouter><WbHeader ctaHref="#quote" /><button>Outside</button></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(toggle);
    const menu = screen.getByRole('navigation', { name: 'Main menu' });
    within(menu).getByRole('link', { name: 'Prices' }).focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle).toHaveFocus();
    expect(menu).not.toBeInTheDocument();
    fireEvent.click(toggle);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('links all neighbourhood guides at first render and distinguishes availability checks', () => {
    const root = document.createElement('div');
    root.innerHTML = renderToStaticMarkup(
      <StaticRouter location="/"><CookieConsentProvider><WorkBehindHomePage /></CookieConsentProvider></StaticRouter>,
    );
    expect(root.querySelector('footer a[href="/#areas"]')).toHaveTextContent('Where we work');
    const section = root.querySelector('#areas')!;
    expect(section.querySelectorAll('nav li a')).toHaveLength(AREAS.length);
    for (const area of AREAS) {
      const link = section.querySelector(`a[href="/cleaning-${area.slug}"]`);
      expect(link).toHaveTextContent(area.name);
      expect(link?.textContent?.includes('Check availability')).toBe(area.coverageConfirmed === false);
    }
    const codes = [...section.querySelectorAll('.wb-codes span')].flatMap(node => node.textContent!.split(' '));
    expect(codes.sort()).toEqual([...COVERAGE_POSTCODES].sort());
    expect(section.querySelector('a[href="/contact#enquiry"]')).toHaveTextContent('Ask about another London area');
  });
});
