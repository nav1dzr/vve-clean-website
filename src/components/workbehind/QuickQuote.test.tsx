import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BookingProvider } from '../../context/BookingContext';
import QuickQuote from './QuickQuote';
import { WbDock } from './WbChrome';

describe('Homepage price interaction', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn().mockReturnValue({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
    render(<MemoryRouter initialEntries={['/#quote']}><BookingProvider><QuickQuote /><WbDock quoteHref="#quote" /></BookingProvider></MemoryRouter>);
  });
  it('opens the room controls in place and can switch to a different calculator', () => {
    fireEvent.click(screen.getByRole('button',{name:/^Carpets/}));
    expect(screen.getByRole('button',{name:'Increase Bedroom quantity'})).toBeEnabled();
    expect(screen.queryByText('Service Type')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Change service'}));
    fireEvent.click(screen.getByRole('button',{name:/^End of tenancy/}));
    expect(screen.getByTestId('property-size-options')).toBeInTheDocument();
  });
  it('keeps the selected basket in the mobile WhatsApp message and clears it on a fresh choice', () => {
    const message = () => new URL(screen.getByRole('link',{name:'WhatsApp'}).getAttribute('href')!).searchParams.get('text');
    fireEvent.click(screen.getByRole('button',{name:/^Carpets/}));
    const bedroom = screen.getByRole('button',{name:'Increase Bedroom quantity'});
    fireEvent.click(bedroom);
    expect(message()).toContain('£85');
    fireEvent.click(bedroom);
    fireEvent.click(screen.getByRole('button',{name:'Increase Hallway quantity'}));
    expect(message()).toContain('£115');
    expect(message()).toContain('Hallway');
    fireEvent.click(screen.getByRole('button',{name:'Change service'}));
    expect(message()).not.toContain('Hallway');
  });
  it('links assessment services directly to their forms', () => {
    expect(screen.getByRole('link',{name:/After builders/})).toHaveAttribute('href','/after-builders-cleaning-london#builders-quote');
    expect(screen.getByRole('link',{name:/Commercial/})).toHaveAttribute('href','/commercial#enquiry');
  });
});
