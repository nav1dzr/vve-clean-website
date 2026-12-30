import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import QuotationSourcePicker from './QuotationSourcePicker';
import QuotationSourceActions from './QuotationSourceActions';

const { fetch } = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../lib/authFetch', () => ({ authFetch: fetch }));
beforeEach(() => fetch.mockReset());

describe('quoting a customer request', () => {
  it('links an existing booking or enquiry to its own draft and quotation history', () => {
    const view = render(<MemoryRouter><QuotationSourceActions bookingId="booking-1" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Create quotation' })).toHaveAttribute('href', '/quotations/new?bookingId=booking-1');
    expect(screen.getByRole('link', { name: 'Quotation history' })).toHaveAttribute('href', '/quotations?bookingId=booking-1');
    view.rerender(<MemoryRouter><QuotationSourceActions requestId="enquiry-2" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Create quotation' })).toHaveAttribute('href', '/quotations/new?requestId=enquiry-2');
    expect(screen.getByRole('link', { name: 'Quotation history' })).toHaveAttribute('href', '/quotations?requestId=enquiry-2');
  });

  it('lets staff choose a booking or enquiry without changing either record or creating a draft', async () => {
    const user = userEvent.setup();
    fetch.mockResolvedValueOnce({ results: [{ id: 'b-1', fullName: 'Example booking', bookingRef: 'B-42' }], hasMore: false })
      .mockResolvedValueOnce({ enquiries: [{ id: 'e-3', full_name: 'Example office', service: 'Office cleaning', created_at: '2026-11-18T12:00:00Z' }], total: 1 });
    render(<MemoryRouter><QuotationSourcePicker /></MemoryRouter>);
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /create from a customer request/i }));
    expect(await screen.findByRole('link', { name: /Example booking/ })).toHaveAttribute('href', '/quotations/new?bookingId=b-1');
    await user.selectOptions(screen.getByRole('combobox'), 'requestId');
    expect(await screen.findByRole('link', { name: /Example office/ })).toHaveAttribute('href', '/quotations/new?requestId=e-3');
    expect(fetch.mock.calls.every(args => args.length === 1)).toBe(true);
  });
});
