import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NeedsAttention from './NeedsAttention';

const { authFetchMock } = vi.hoisted(() => ({ authFetchMock: vi.fn() }));
vi.mock('../lib/authFetch', () => ({ authFetch: (...args: unknown[]) => authFetchMock(...args) }));

const counts = (overrides: Record<string, number | null> = {}) => ({
  today: '2026-11-16', recentJobsFrom: '2026-10-17', yesterday: '2026-11-15', emailQueueEnabled: true,
  counts: {
    newEnquiries: 0, requestsToReview: 0, depositsAwaited: 0, jobsToComplete: 0, invoicesNotEmailed: 0,
    invoicesOverdue: 0, invoicesUnpaid: 0, emailsNeedingAttention: 0, emailsScheduled: 0, ...overrides,
  },
});
const show = () => render(<MemoryRouter><NeedsAttention /></MemoryRouter>);

describe('NeedsAttention', () => {
  beforeEach(() => { authFetchMock.mockReset(); });

  it('lists only what is waiting, each as a link to where it is handled', async () => {
    authFetchMock.mockResolvedValue(counts({ newEnquiries: 2, invoicesOverdue: 1, invoicesNotEmailed: 3, invoicesUnpaid: 4, emailsScheduled: 1 }));
    show();
    expect(await screen.findByRole('link', { name: /2 new enquiries to answer/ })).toHaveAttribute('href', '/enquiries');
    expect(screen.getByRole('link', { name: /1 invoice is overdue/ })).toHaveAttribute('href', '/invoices?overdue=1');
    expect(screen.getByRole('link', { name: /3 invoices issued but not emailed/ })).toHaveAttribute('href', '/invoices?delivery=unsent');
    expect(screen.getByRole('link', { name: '4 invoices awaiting payment' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 email scheduled' })).toBeInTheDocument();
    expect(screen.queryByText(/deposit/)).not.toBeInTheDocument();
    expect(authFetchMock).toHaveBeenCalledWith('/api/dashboard-summary?view=attention');
  });

  it('says so plainly when nothing is waiting', async () => {
    authFetchMock.mockResolvedValue(counts());
    show();
    expect(await screen.findByText('Nothing is waiting for you right now.')).toBeInTheDocument();
  });

  it('groups open agreements into one list with booking links and London deadlines', async () => {
    authFetchMock.mockResolvedValueOnce({
      ...counts({depositsAwaited:1, requestsToReview:1}),
      followUps:{
        asOf:'2026-07-16T09:30:00Z', truncated:false,
        items:[
          {id:'offer', kind:'expiring', deadline:'2026-07-16T11:15:00Z', reference:'EXAMPLE1'},
          {id:'unsent', kind:'unsent', received:'2026-07-16T09:00:00Z', reference:'EXAMPLE2'},
          {id:'closed', kind:'expired', deadline:'2026-07-15T22:00:00Z', reference:'EXAMPLE3'},
          {id:'manual', kind:'noDeposit', firstReplyAt:'2026-07-15T13:00:00Z', reference:'EXAMPLE4'},
        ],
      },
    }).mockResolvedValueOnce({...counts(), followUps:{items:[],truncated:false}});
    show();
    const summary = await screen.findByText(/4 bookings to follow up/);
    expect(summary).toHaveTextContent('1 expiring within 6 hours');
    expect(screen.queryByText(/waiting for a deposit/)).not.toBeInTheDocument();
    fireEvent.click(summary);
    expect(screen.getByRole('link',{name:/Deposit hold ends soon.*12:15/})).toHaveAttribute('href','/bookings/offer');
    expect(screen.getByRole('link',{name:/Agreement not sent/})).toHaveAttribute('href','/bookings/unsent');
    expect(screen.getByRole('link',{name:/Hold expired/})).toHaveAttribute('href','/bookings/closed');
    expect(screen.getByRole('link',{name:/No deposit required.*First reply.*14:00.*Do not request a deposit/})).toHaveAttribute('href','/bookings/manual');
    expect(screen.getByText(/Check the last conversation/)).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Refresh list'}));
    expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument();
    expect(authFetchMock.mock.calls).toEqual(Array(2).fill(['/api/dashboard-summary?view=attention']));
  });

  it('warns if the agreement check failed and keeps unrelated actions available', async () => {
    authFetchMock.mockResolvedValue({...counts({newEnquiries:1, requestsToReview:null, depositsAwaited:null}), followUps:null});
    show();
    expect(await screen.findByRole('button',{name:'Retry follow-ups'})).toBeVisible();
    expect(screen.getByRole('link',{name:/1 new enquiry/})).toBeInTheDocument();
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull();
  });

  it('never presents a count that could not be read as zero', async () => {
    authFetchMock.mockResolvedValue(counts({ invoicesOverdue: null, newEnquiries: 1 }));
    show();
    expect(await screen.findByText(/One check could not be loaded/)).toBeInTheDocument();
    expect(screen.queryByText('Nothing is waiting for you right now.')).not.toBeInTheDocument();
  });

  it('offers a reload when the list cannot be loaded, without hiding the rest of Home', async () => {
    authFetchMock.mockRejectedValue(new Error('offline'));
    show();
    expect(await screen.findByRole('button', { name: 'Reload to-do list' })).toBeInTheDocument();
  });
});
