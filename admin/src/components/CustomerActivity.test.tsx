import { it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CustomerActivity from './CustomerActivity';
import type { CustomerHistoryResponse } from '../types/customer';

it('orders and filters the timeline and only shortcuts from saved links', async () => {
  const customer = {
    id:'c', activity:{ unavailable:['emails'], limited:false, entries:[
      { id:'e', type:'enquiry', at:'2026-11-14', status:'new', possible:true },
      { id:'q', type:'quotation', at:'2026-11-17', status:'draft', reference:'Q-000014' },
    ] },
    bookings:[{id:'b', match:'saved', createdAt:'2026-11-15', status:'new', journeyState:'confirmed'}],
    invoices:[{ id:'old', supersededByInvoiceId:'new', createdAt:'2026-10-12', documentStatus:'issued', paymentStatus:'unpaid' }], receipts:[],
  } as unknown as CustomerHistoryResponse;
  render(<MemoryRouter><CustomerActivity customer={customer} /></MemoryRouter>);
  expect(screen.getByRole('status')).toHaveTextContent('emails');
  expect(screen.getAllByRole('link')[0]).toHaveAttribute('href','/quotations/q');
  expect(screen.getByText('Confirmed')).toBeInTheDocument();
  expect(screen.getByText('Replaced')).toBeInTheDocument();
  expect(screen.queryByText('Unpaid')).not.toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Create quotation'})).toHaveAttribute('href','/quotations/new?bookingId=b');
  await userEvent.selectOptions(screen.getByLabelText('Filter customer activity'),'enquiry');
  expect(screen.getByText('Contact match only')).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute('href','/enquiries?enquiry=e');
});
