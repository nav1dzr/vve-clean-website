import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BookingFollowUp, WeeklyBookingSummary } from './BookingFollowUp';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../lib/authFetch', () => ({ authFetch: request }));
const initial = { firstReplyAt: null, accepted: false, lost: false, reason: null, revision: 0 };
const path = '/api/bookings/fixture?action=follow-up';
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save follow-up' }));

describe('Staff follow-up', () => {
  beforeEach(() => {
    request.mockReset().mockImplementation(async (_path, options) => options
      ? { ...JSON.parse(options.body), revision: 1 } : initial);
  });

  it('keeps unknowns blank, converts London time and records a reason only when given', async () => {
    render(<BookingFollowUp bookingId="fixture" />);
    const input = await screen.findByLabelText(/First personal reply/);
    expect(input).toHaveValue('');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save follow-up' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '2026-07-01T11:15' } });
    fireEvent.click(screen.getByLabelText('Customer agreed the job'));
    fireEvent.click(screen.getByLabelText('Job lost'));
    expect(screen.getByRole('combobox')).toHaveValue('');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'price' } });
    save();
    expect(await screen.findByText('Follow-up saved.')).toBeVisible();
    expect(request.mock.calls.map(c => c[0])).toEqual([path, path]);
    expect(request.mock.calls[1][1].method).toBe('POST');
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
      firstReplyAt: '2026-07-01T10:15:00.000Z', accepted: true, lost: true, reason: 'price', revision: 0,
    });
  });

  it.each(['2025-03-30T01:15', '2025-10-26T01:30'])('rejects a UK clock change at %s', async value => {
    render(<BookingFollowUp bookingId="fixture" />);
    fireEvent.change(await screen.findByLabelText(/First personal reply/), { target: { value } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('clocks change');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('clears the reason when correcting a lost job and recovers safely from a conflicting edit', async () => {
    request.mockResolvedValueOnce({ ...initial, lost: true, reason: 'price', revision: 2 })
      .mockRejectedValueOnce(new Error('Another update was saved.'));
    render(<BookingFollowUp bookingId="fixture" />);
    fireEvent.click(await screen.findByLabelText('Job lost'));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Another update');
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ ...initial, revision: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved details' }));
    expect(await screen.findByLabelText('Job lost')).not.toBeChecked();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('allows personal replies on confirmed work without offering to mark it lost', async () => {
    render(<BookingFollowUp bookingId="fixture" canRecordLoss={false} />);
    expect(await screen.findByLabelText(/First personal reply/)).toBeVisible();
    expect(screen.queryByLabelText('Job lost')).toBeNull();
  });

  it('keeps weekly measures distinct and lets staff compare two weeks after a failed load', async () => {
    const week = { weekStart: '2026-06-01', saved: 7, offered: 5, accepted: 2, paid: 1, replied: 3, confirmed: 2, lost: 1, unknown: 4 };
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ weeks: [week, { ...week, weekStart: '2026-05-25', saved: 9, unknown: 6 }] });
    render(<WeeklyBookingSummary />);
    expect(await screen.findByText('Weekly totals are unavailable.')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry weekly totals' }));
    expect((await screen.findByText('Unknown')).nextElementSibling).toHaveTextContent('4');
    expect(screen.getByText('Accepted').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Deposit paid').nextElementSibling).toHaveTextContent('1');
    fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-05-25' } });
    expect(screen.getByText('Unknown').nextElementSibling).toHaveTextContent('6');
  });
});
