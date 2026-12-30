import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import InvoiceDetailPage from './InvoiceDetailPage';
import { ApiError } from '../lib/authFetch';
import type { InvoiceDetail } from '../types/invoice';
import { readPendingInvoicePayment } from '../lib/pendingInvoicePayment';

const { authFetchMock, authFetchBlobMock } = vi.hoisted(() => ({
  authFetchMock: vi.fn(),
  authFetchBlobMock: vi.fn(),
}));

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({ admin: { id: 'admin-1', email: 'owner@example.invalid', displayName: 'Audit owner' } }),
}));

beforeEach(() => { window.sessionStorage.clear(); });

vi.mock('../lib/authFetch', () => {
  class MockApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }
  return {
    authFetch: (...args: unknown[]) => authFetchMock(...args),
    authFetchBlob: (...args: unknown[]) => authFetchBlobMock(...args),
    ApiError: MockApiError,
  };
});

function renderDetail(id = 'inv-1') {
  return render(
    <MemoryRouter initialEntries={[`/invoices/${id}`]}>
      <Routes>
        <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const draftInvoice: InvoiceDetail = {
  id: 'inv-1', bookingId: null, invoiceNumber: null,
  customer: { name: 'Jane Doe', email: 'jane@example.com', phone: null, address: null, postcode: null },
  poReference: null, issueDate: null, dueDate: null, serviceDate: null, bookingRefSnapshot: null,
  currency: 'GBP', subtotal: 100, documentDiscount: 0, taxTotal: 0, total: 100,
  depositApplied: 0, amountPaid: 0, amountDue: 100,
  customerNotes: null, internalNotes: null, paymentTerms: 'Payment due within 14 days.',
  documentStatus: 'draft', paymentStatus: 'unpaid', voidReason: null,
  createdByAdminId: 'admin-1', issuedByAdminId: null, documentVersion: 1, duplicatedFromId: null,
  revisedFromInvoiceId: null, revisedFromInvoiceNumber: null, revisedFromIssueDate: null,
  supersededByInvoiceId: null, supersededAt: null,
  paymentOption: 'bank_transfer', stripePaymentLinkUrl: null, serviceContact: null,
  paymentInstructions: { paymentOption: 'bank_transfer', bankDetails: null, stripePaymentLinkUrl: null },
  invoiceRecipientEmail: null, receiptRecipientEmail: null, billingCustomerId: null, serviceCustomerId: null,
  createdAt: '2026-07-16T00:00:00.000Z', updatedAt: '2026-07-16T00:00:00.000Z',
  issuedAt: null, sentAt: null, paidAt: null, voidAt: null,
  items: [{ id: 'item-1', description: 'Deep clean', quantity: 1, unitPrice: 100, lineDiscount: 0, lineTotal: 100, sortOrder: 0 }],
  payments: [],
};

const issuedInvoice = {
  ...draftInvoice,
  invoiceNumber: 'INV-2026-000001',
  documentStatus: 'issued',
  issueDate: '2026-07-16',
  dueDate: '2026-07-30',
  issuedAt: '2026-07-16T00:00:00.000Z',
};

const bothInstructions = {
  paymentOption: 'both' as const,
  bankDetails: { accountName: 'Example Cleaning', sortCode: '00-00-00', accountNumber: '00000000', referenceInstructions: 'Use the full invoice reference.' },
  stripePaymentLinkUrl: 'https://buy.stripe.com/test_invoice',
};

function mockRouteBasedFetch(invoice: typeof draftInvoice, events: unknown[] = [], receipts: Array<Record<string, unknown>> = []) {
  authFetchMock.mockImplementation((path: string) => {
    if (path.includes('action=events')) return Promise.resolve({ results: events });
    if (path.startsWith('/api/receipts')) return Promise.resolve({ results: receipts, page: 1, pageSize: 1, totalCount: receipts.length, hasMore: false });
    return Promise.resolve(invoice);
  });
}

describe('InvoiceDetailPage — draft', () => {
  beforeEach(() => {
    authFetchMock.mockReset();
    authFetchBlobMock.mockReset();
  });

  it('renders the editable line-item form with a DRAFT notice', async () => {
    mockRouteBasedFetch(draftInvoice);
    renderDetail();
    expect(await screen.findByText(/no formal number is allocated yet/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Jane Doe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Deep clean')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /issue invoice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete draft/i })).toBeInTheDocument();
  });

  it('keeps both saved customer records when editing a draft without a separate service address', async () => {
    const user = userEvent.setup();
    mockRouteBasedFetch({ ...draftInvoice, billingCustomerId: 'test-payer', serviceCustomerId: 'test-owner' });
    renderDetail();
    await user.type(await screen.findByLabelText('Payment terms'), ' Test change');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const patch = authFetchMock.mock.calls.find(([, options]) => options?.method === 'PATCH');
    expect(JSON.parse(patch![1].body)).toMatchObject({
      billingCustomerId: 'test-payer', serviceCustomerId: 'test-owner', serviceContact: null,
    });
  });

  it('shows the saved draft payment details and hides them while the payment choice is being edited', async () => {
    mockRouteBasedFetch({ ...draftInvoice, paymentOption: 'both', stripePaymentLinkUrl: bothInstructions.stripePaymentLinkUrl, paymentInstructions: bothInstructions });
    renderDetail();
    await screen.findByText('Invoice number assigned on issue');
    expect(screen.getByText('Example Cleaning')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Stripe payment link' })).toHaveAttribute('href', bothInstructions.stripePaymentLinkUrl);
    await userEvent.click(screen.getByRole('radio', { name: 'Bank transfer' }));
    expect(screen.queryByRole('heading', { name: 'Payment instructions on saved draft' })).not.toBeInTheDocument();
  });

  it('retains the booking balance warning when a linked saved draft is reopened without changing its amounts', async () => {
    const linkedDraft = { ...draftInvoice, bookingId: 'paid-booking' };
    authFetchMock.mockImplementation((path: string) => {
      if (path === '/api/bookings/paid-booking?action=journey') return Promise.resolve({ journey: { state: 'paid' }, payments: [{ kind: 'manual_balance', amount_pence: 10000 }] });
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      return Promise.resolve(linkedDraft);
    });
    const first = renderDetail();
    expect(await screen.findByText('A balance payment is recorded on this booking')).toBeInTheDocument();
    first.unmount();
    renderDetail();
    expect(await screen.findByText('A balance payment is recorded on this booking')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review booking payments' })).toHaveAttribute('href', '/bookings/paid-booking');
    expect(screen.getByRole('spinbutton', { name: /booking deposit received/i })).toHaveValue(0);
    expect(screen.getByLabelText('Unit price (£)')).toHaveValue('100');
    expect(screen.getByRole('button', { name: /issue invoice/i })).toBeEnabled();
    expect(authFetchMock.mock.calls.every((call) => !call[1]?.method || call[1].method === 'GET')).toBe(true);
  });

  it('keeps a linked draft editable when booking balance history is unavailable without asserting a payment', async () => {
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=journey')) return Promise.reject(new ApiError(503, 'Unavailable'));
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      return Promise.resolve({ ...draftInvoice, bookingId: 'paid-booking' });
    });
    renderDetail();
    expect(await screen.findByText('Could not check booking payments')).toBeInTheDocument();
    expect(screen.queryByText('A balance payment is recorded on this booking')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Retry payment check' })).toBeEnabled();
  });

  it('issuing shows an inline confirmation before calling the API', async () => {
    mockRouteBasedFetch(draftInvoice);
    const user = userEvent.setup();
    renderDetail();
    await screen.findByDisplayValue('Jane Doe');

    await user.click(screen.getByRole('button', { name: /issue invoice/i }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();

    const issueCallsBefore = authFetchMock.mock.calls.filter((c) => (c[0] as string).includes('action=issue')).length;
    expect(issueCallsBefore).toBe(0);
  });

  it('confirming issue calls POST /issue', async () => {
    mockRouteBasedFetch(draftInvoice);
    const user = userEvent.setup();
    renderDetail();
    await screen.findByDisplayValue('Jane Doe');

    await user.click(screen.getByRole('button', { name: /issue invoice/i }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: /issue invoice/i }));

    await waitFor(() => {
      const issueCalls = authFetchMock.mock.calls.filter((c) => (c[0] as string).includes('action=issue'));
      expect(issueCalls.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('blocks issuing/previewing unsaved edits and sends the current version only after saving them', async () => {
    let current = draftInvoice;
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string);
        expect(body.expectedUpdatedAt).toBe(draftInvoice.updatedAt);
        current = { ...current, updatedAt: '2026-09-13T12:00:00.000Z',
          items: [{ ...current.items[0], unitPrice: body.items[0].unitPrice }] };
        return Promise.resolve({ ok: true });
      }
      return Promise.resolve(current);
    });
    const user = userEvent.setup();
    renderDetail();
    const price = await screen.findByLabelText('Unit price (£)');
    await user.clear(price);
    await user.type(price, '145');
    expect(screen.getByRole('button', { name: /issue invoice/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /preview pdf/i })).toBeDisabled();
    expect(screen.getByText(/Save your changes before previewing or issuing/)).toBeInTheDocument();
    expect(authFetchMock.mock.calls.some((call) => String(call[0]).includes('action=issue'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /issue invoice/i })).toBeEnabled());
    expect(screen.getByLabelText('Unit price (£)')).toHaveValue('145');
    expect(window.sessionStorage.length).toBe(0);
    await user.click(screen.getByRole('button', { name: /issue invoice/i }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /issue invoice/i }));
    await waitFor(() => {
      const call = authFetchMock.mock.calls.find((entry) => String(entry[0]).includes('action=issue'));
      expect(JSON.parse(call![1].body as string)).toEqual({ expectedUpdatedAt: current.updatedAt });
    });
  });

  it('restores unsaved edits on the same draft after remounting and blocks issuing the saved older amount', async () => {
    mockRouteBasedFetch(draftInvoice);
    const first = renderDetail();
    fireEvent.change(await screen.findByLabelText('Unit price (£)'), { target: { value: '145.' } });
    first.unmount();
    renderDetail();
    expect(await screen.findByLabelText('Unit price (£)')).toHaveValue('145.');
    expect(screen.getByRole('status')).toHaveTextContent('Recovered');
    expect(screen.getByRole('button', { name: /issue invoice/i })).toBeDisabled();
  });

  it('keeps edits on a version conflict and requires review before another save or issue', async () => {
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (init?.method === 'PATCH') return Promise.reject(new ApiError(409, 'This invoice changed. Reload it before saving.'));
      return Promise.resolve(draftInvoice);
    });
    const user = userEvent.setup();
    renderDetail();
    fireEvent.change(await screen.findByLabelText('Unit price (£)'), { target: { value: '145' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/Copy any changes you need/)).toBeInTheDocument();
    expect(screen.getByLabelText('Unit price (£)')).toHaveValue('145');
    expect(window.sessionStorage.length).toBe(1);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /issue invoice/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reload saved invoice' })).toBeEnabled();
  });

  it('does not restore edits into an invoice that has now been issued', async () => {
    mockRouteBasedFetch(draftInvoice);
    const first = renderDetail();
    fireEvent.change(await screen.findByLabelText('Unit price (£)'), { target: { value: '145' } });
    first.unmount();
    mockRouteBasedFetch(issuedInvoice);
    renderDetail();
    expect(await screen.findByText('INV-2026-000001')).toBeInTheDocument();
    expect(screen.queryByLabelText('Unit price (£)')).not.toBeInTheDocument();
    expect(window.sessionStorage.length).toBe(0);
  });

});

describe('InvoiceDetailPage — issued', () => {
  beforeEach(() => {
    authFetchMock.mockReset();
    authFetchBlobMock.mockReset();
  });

  it('shows both customer methods with the bank account and invoice reference from the saved instructions', async () => {
    mockRouteBasedFetch({ ...issuedInvoice, paymentOption: 'both', stripePaymentLinkUrl: 'https://buy.stripe.com/test_stale', paymentInstructions: bothInstructions });
    renderDetail();
    const panel = (await screen.findByRole('heading', { name: 'Payment instructions' })).closest('section')!;
    for (const text of ['Bank transfer', 'Example Cleaning', '00-00-00', '00000000', issuedInvoice.invoiceNumber, 'Use the full invoice reference.']) {
      expect(within(panel).getByText(text)).toBeInTheDocument();
    }
    expect(within(panel).getByRole('link', { name: 'Open Stripe payment link' })).toHaveAttribute('href', bothInstructions.stripePaymentLinkUrl);
  });

  it.each(['bank_transfer', 'stripe_payment_link'] as const)('shows only the selected method for %s', async (paymentOption) => {
    mockRouteBasedFetch({ ...issuedInvoice, paymentInstructions: { ...bothInstructions, paymentOption } });
    renderDetail();
    const panel = (await screen.findByRole('heading', { name: 'Payment instructions' })).closest('section')!;
    expect(Boolean(within(panel).queryByText('Account number'))).toBe(paymentOption === 'bank_transfer');
    expect(Boolean(within(panel).queryByRole('link', { name: 'Open Stripe payment link' }))).toBe(paymentOption === 'stripe_payment_link');
  });

  it('explains incomplete historical bank details while identifying the saved card method', async () => {
    mockRouteBasedFetch({ ...issuedInvoice, paymentInstructions: { ...bothInstructions, bankDetails: null } });
    renderDetail();
    expect(await screen.findByText(/no complete bank details on record/i)).toBeInTheDocument();
    expect(screen.queryByText('Account number')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Stripe payment link' })).toHaveAttribute('href', bothInstructions.stripePaymentLinkUrl);
  });

  it('shows a settled invoice as closed for card collection', async () => {
    mockRouteBasedFetch({ ...issuedInvoice, paymentStatus: 'paid', amountDue: 0, paymentInstructions: bothInstructions });
    renderDetail();
    await screen.findByText(/closed for collection/i);
    expect(screen.queryByRole('link', { name: 'Open Stripe payment link' })).not.toBeInTheDocument();
  });
  it('renders a read-only view with the invoice number and action buttons', async () => {
    mockRouteBasedFetch(issuedInvoice, [{ id: 'e1', eventType: 'issued', adminId: 'admin-1', metadata: null, createdAt: '2026-07-16T00:00:00.000Z' }]);
    renderDetail();

    expect(await screen.findByText('INV-2026-000001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^download$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^send$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /void invoice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /correct customer or address details/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adjust services or price/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create similar invoice/i })).toBeInTheDocument();
  });

  it('corrects an email typo in place and sends only contact fields to ?action=correctDetails', async () => {
    mockRouteBasedFetch(issuedInvoice);
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole('button', { name: /correct customer or address details/i }));
    const dialog = await screen.findByRole('dialog', { name: /correct customer or address details/i });
    const email = within(dialog).getAllByLabelText(/^email$/i)[0];
    await user.clear(email);
    await user.type(email, 'jane@example.co.uk');
    await user.click(within(dialog).getByRole('button', { name: /save correction.*regenerate pdf/i }));

    await waitFor(() => {
      const calls = authFetchMock.mock.calls.filter((call) => (call[0] as string).includes('action=correctDetails'));
      expect(calls).toHaveLength(1);
      const payload = JSON.parse((calls[0][1] as RequestInit).body as string);
      expect(payload.customer.email).toBe('jane@example.co.uk');
      expect(payload).not.toHaveProperty('items');
      expect(payload).not.toHaveProperty('total');
    });
  });

  it('explains that service or price changes use a preserved revised draft', async () => {
    mockRouteBasedFetch(issuedInvoice);
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole('button', { name: /adjust services or price/i }));
    const dialog = await screen.findByRole('dialog', { name: /adjust services or price/i });
    expect(within(dialog).getByText(/original invoice will remain preserved/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/nothing will be sent/i)).toBeInTheDocument();
  });

  it('does not render the draft edit form for an issued invoice', async () => {
    mockRouteBasedFetch(issuedInvoice);
    renderDetail();
    await screen.findByText('INV-2026-000001');
    expect(screen.queryByDisplayValue('Jane Doe')).not.toBeInTheDocument();
  });

  it('shows the payment history section with recorded payments', async () => {
    const paidInvoice = {
      ...issuedInvoice,
      amountPaid: 50,
      amountDue: 50,
      paymentStatus: 'partially_paid',
      payments: [{ id: 'p1', amount: 50, paymentDate: '2026-07-16', method: 'card', reference: null, notes: null, createdByAdminId: 'admin-1', createdAt: '2026-07-16T00:00:00.000Z', reversedAt: null, reversedByAdminId: null, reversalReason: null }],
    };
    mockRouteBasedFetch(paidInvoice);
    renderDetail();
    expect(await screen.findByText(/£50\.00 · card/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reverse/i })).toBeInTheDocument();
  });

  it('shows an empty-state message when there are no payments yet', async () => {
    mockRouteBasedFetch(issuedInvoice);
    renderDetail();
    expect(await screen.findByText('No payments recorded yet.')).toBeInTheDocument();
  });

  it('shows "Send payment reminder" while there is an outstanding balance', async () => {
    mockRouteBasedFetch(issuedInvoice); // amountDue: 100, inherited from draftInvoice
    renderDetail();
    expect(await screen.findByRole('button', { name: /send payment reminder/i })).toBeInTheDocument();
  });

  it('sending a payment reminder shows the recipient/invoice/service/amount/date summary and calls ?action=remind', async () => {
    mockRouteBasedFetch(issuedInvoice);
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole('button', { name: /send payment reminder/i }));
    const dialog = await screen.findByRole('dialog', { name: /send payment reminder/i });
    expect(within(dialog).getByText('INV-2026-000001')).toBeInTheDocument();
    expect(within(dialog).getByText('Deep clean')).toBeInTheDocument();
    expect(within(dialog).getByText('£100.00')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-07-30')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /send reminder/i }));

    await waitFor(() => {
      const remindCalls = authFetchMock.mock.calls.filter((c) => (c[0] as string).includes('action=remind'));
      expect(remindCalls.length).toBeGreaterThanOrEqual(1);
      expect(remindCalls[0][1]).toEqual(expect.objectContaining({ method: 'POST' }));
    });
  });

  it('once fully paid: hides Send/Resend and "Send payment reminder", and links to the receipt instead', async () => {
    const paidInvoice = { ...issuedInvoice, amountPaid: 100, amountDue: 0, paymentStatus: 'paid' };
    mockRouteBasedFetch(paidInvoice, [], [{ id: 'rec-1', receiptNumber: 'REC-2026-000001', customerName: 'Jane Doe', totalPaid: 100, paymentDate: '2026-07-20', createdAt: '2026-07-20T00:00:00.000Z' }]);
    renderDetail();

    const receiptLink = await screen.findByRole('link', { name: /view.*send receipt/i });
    expect(receiptLink).toHaveAttribute('href', '/receipts/rec-1');
    expect(screen.queryByRole('button', { name: /^send$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^resend$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /send payment reminder/i })).not.toBeInTheDocument();
  });

  it('recording a partial payment with the acknowledgement checkbox ticked sends ?action=paymentAck with the new paymentId', async () => {
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.includes('action=payments')) {
        return Promise.resolve({ ok: true, paymentId: 'payment-1', amountPaid: 40, amountDue: 60, paymentStatus: 'partially_paid', receiptId: null });
      }
      if (path.includes('action=paymentAck')) return Promise.resolve({ ok: true, to: 'jane@example.com' });
      void init;
      return Promise.resolve(issuedInvoice);
    });
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    const dialog = await screen.findByRole('dialog', { name: /record payment/i });
    await user.clear(within(dialog).getByLabelText(/amount/i));
    await user.type(within(dialog).getByLabelText(/amount/i), '40');
    await user.click(within(dialog).getByLabelText(/send payment acknowledgement email/i));
    await user.click(within(dialog).getByRole('button', { name: /^record payment$/i }));

    await waitFor(() => {
      const ackCalls = authFetchMock.mock.calls.filter((c) => (c[0] as string).includes('action=paymentAck'));
      expect(ackCalls.length).toBe(1);
      expect(JSON.parse((ackCalls[0][1] as RequestInit).body as string)).toEqual({ paymentId: 'payment-1' });
    });
  });

  it.each([
    { amount: 40, paymentStatus: 'partially_paid', receiptId: null },
    { amount: 100, paymentStatus: 'paid', receiptId: 'existing-receipt' },
  ])('retries the same payment operation without sending another message for a replayed $paymentStatus result', async ({ amount, paymentStatus, receiptId }) => {
    const paymentBodies: Array<Record<string, unknown>> = [];
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.includes('action=payments')) {
        paymentBodies.push(JSON.parse(init!.body as string));
        if (paymentBodies.length === 1) return Promise.reject(new ApiError(504, 'The connection timed out.'));
        return Promise.resolve({
          ok: true, replayed: true, paymentId: 'existing-payment',
          amountPaid: amount, amountDue: 100 - amount, paymentStatus, receiptId,
        });
      }
      return Promise.resolve(issuedInvoice);
    });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    const dialog = await screen.findByRole('dialog', { name: /record payment/i });
    await user.clear(within(dialog).getByLabelText(/amount/i));
    await user.type(within(dialog).getByLabelText(/amount/i), String(amount));
    if (paymentStatus === 'partially_paid') {
      await user.click(within(dialog).getByLabelText(/send payment acknowledgement email/i));
    }
    await user.click(within(dialog).getByRole('button', { name: /^record payment$/i }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('connection timed out');
    await user.click(within(dialog).getByRole('button', { name: 'Retry same request' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /record payment/i })).not.toBeInTheDocument());
    expect(paymentBodies).toHaveLength(2);
    expect(paymentBodies[0].operationId).toEqual(expect.any(String));
    expect(paymentBodies[0].operationId).toBeTruthy();
    expect(paymentBodies[1].operationId).toBe(paymentBodies[0].operationId);
    const writes = authFetchMock.mock.calls.filter((call) => call[1]?.method === 'POST');
    expect(writes).toHaveLength(2);
    expect(writes.every((call) => String(call[0]).includes('action=payments'))).toBe(true);
  });

  it('can review and resolve an uncertain request after reopening a now-paid invoice without recording it twice', async () => {
    let current = issuedInvoice;
    const requests: Array<Record<string, unknown>> = [];
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.startsWith('/api/receipts')) return Promise.resolve({ results: [], page: 1, pageSize: 1, totalCount: 0, hasMore: false });
      if (path.includes('action=payments')) {
        requests.push(JSON.parse(init!.body as string));
        if (requests.length === 1) {
          current = { ...issuedInvoice, paymentStatus: 'paid', amountPaid: 100, amountDue: 0 };
          return Promise.reject(new ApiError(504, 'Response lost after recording.'));
        }
        return Promise.resolve({ ok: true, replayed: true, paymentId: 'already-recorded', amountPaid: 100, amountDue: 0, paymentStatus: 'paid', receiptId: 'existing-receipt' });
      }
      return Promise.resolve(current);
    });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    let dialog = await screen.findByRole('dialog', { name: /record payment/i });
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Review payment request' }));
    dialog = await screen.findByRole('dialog', { name: /record payment/i });
    expect(within(dialog).getByLabelText(/amount/i)).toHaveValue(100);
    expect(within(dialog).getByRole('button', { name: 'Retry same request' })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Retry same request' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /record payment/i })).not.toBeInTheDocument());
    expect(requests).toHaveLength(2);
    expect(requests[1].operationId).toBe(requests[0].operationId);
    expect(window.sessionStorage.length).toBe(0);
    expect(authFetchMock.mock.calls.filter((call) => call[1]?.method === 'POST')).toHaveLength(2);
  });

  it('a late response for a discarded older attempt cannot clear or close a newer payment request', async () => {
    let resolveOlder!: (value: unknown) => void;
    const requests: Array<Record<string, unknown>> = [];
    authFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.includes('action=payments')) {
        requests.push(JSON.parse(init!.body as string));
        if (requests.length === 1) return new Promise((resolve) => { resolveOlder = resolve; });
        return new Promise(() => {});
      }
      return Promise.resolve(issuedInvoice);
    });
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderDetail();
    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    let dialog = await screen.findByRole('dialog', { name: /record payment/i });
    fireEvent.change(within(dialog).getByLabelText(/amount/i), { target: { value: '40' } });
    await user.click(within(dialog).getByLabelText(/send payment acknowledgement email/i));
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Review payment request' }));
    dialog = await screen.findByRole('dialog', { name: /record payment/i });
    await user.click(within(dialog).getByRole('checkbox', { name: /checked the invoice payment history/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Clear reviewed request' }));
    fireEvent.change(within(dialog).getByLabelText(/amount/i), { target: { value: '30' } });
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    expect(requests).toHaveLength(2);
    expect(requests[1].operationId).not.toBe(requests[0].operationId);
    await act(async () => {
      resolveOlder({ ok: true, paymentId: 'older-payment', amountPaid: 40, amountDue: 60, paymentStatus: 'partially_paid', receiptId: null });
    });
    expect(screen.getByRole('dialog', { name: /record payment/i })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/amount/i)).toHaveValue(30);
    const pending = readPendingInvoicePayment({ userId: 'admin-1', invoiceId: 'inv-1' });
    expect(pending.status).toBe('pending');
    if (pending.status === 'pending') expect(pending.input.operationId).toBe(requests[1].operationId);
    expect(authFetchMock.mock.calls.some((call) => String(call[0]).includes('action=paymentAck'))).toBe(false);
    confirm.mockRestore();
  });

  it('a slow acknowledgement cannot close a newer payment form after the first payment was confirmed', async () => {
    let current = issuedInvoice;
    let resolveAcknowledgement!: (value: unknown) => void;
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.includes('action=payments')) {
        current = { ...issuedInvoice, amountPaid: 40, amountDue: 60, paymentStatus: 'partially_paid' };
        return Promise.resolve({ ok: true, paymentId: 'confirmed-payment', amountPaid: 40, amountDue: 60, paymentStatus: 'partially_paid', receiptId: null });
      }
      if (path.includes('action=paymentAck')) return new Promise((resolve) => { resolveAcknowledgement = resolve; });
      return Promise.resolve(current);
    });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    let dialog = await screen.findByRole('dialog', { name: /record payment/i });
    fireEvent.change(within(dialog).getByLabelText(/amount/i), { target: { value: '40' } });
    await user.click(within(dialog).getByLabelText(/send payment acknowledgement email/i));
    await user.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /record payment/i })).not.toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    dialog = await screen.findByRole('dialog', { name: /record payment/i });
    expect(within(dialog).getByLabelText(/amount/i)).toHaveValue(60);
    fireEvent.change(within(dialog).getByLabelText('Reference (optional)'), { target: { value: 'New unsent request' } });
    const callsBeforeEmailResponse = authFetchMock.mock.calls.length;
    await act(async () => { resolveAcknowledgement({ ok: true, to: 'jane@example.com' }); });
    expect(screen.getByRole('dialog', { name: /record payment/i })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Reference (optional)')).toHaveValue('New unsent request');
    expect(authFetchMock.mock.calls).toHaveLength(callsBeforeEmailResponse);
  });

  it('does not send an acknowledgement email when the checkbox is left unticked', async () => {
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.includes('action=payments')) {
        return Promise.resolve({ ok: true, paymentId: 'payment-1', amountPaid: 40, amountDue: 60, paymentStatus: 'partially_paid', receiptId: null });
      }
      return Promise.resolve(issuedInvoice);
    });
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole('button', { name: /record payment/i }));
    const dialog = await screen.findByRole('dialog', { name: /record payment/i });
    await user.clear(within(dialog).getByLabelText(/amount/i));
    await user.type(within(dialog).getByLabelText(/amount/i), '40');
    await user.click(within(dialog).getByRole('button', { name: /^record payment$/i }));

    await waitFor(() => {
      expect(authFetchMock.mock.calls.some((c) => (c[0] as string).includes('action=payments'))).toBe(true);
    });
    expect(authFetchMock.mock.calls.some((c) => (c[0] as string).includes('action=paymentAck'))).toBe(false);
  });
});

describe('InvoiceDetailPage — not found / error', () => {
  beforeEach(() => {
    authFetchMock.mockReset();
    authFetchBlobMock.mockReset();
  });

  it('shows a not-found state for a 404', async () => {
    authFetchMock.mockRejectedValue(new ApiError(404, 'Invoice not found'));
    renderDetail();
    expect(await screen.findByText('Invoice not found')).toBeInTheDocument();
  });

  it('shows a retryable error state for a 500', async () => {
    authFetchMock.mockRejectedValue(new ApiError(500, 'Server error'));
    renderDetail();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('InvoiceDetailPage — isolated loading and receipt recovery', () => {
  beforeEach(() => {
    authFetchMock.mockReset();
    authFetchBlobMock.mockReset();
  });

  function renderWithNavigation() {
    return render(
      <MemoryRouter initialEntries={['/invoices/inv-1']}>
        <Link to="/invoices/inv-2">Open second invoice</Link>
        <Routes><Route path="/invoices/:id" element={<InvoiceDetailPage />} /></Routes>
      </MemoryRouter>,
    );
  }

  it('ignores a late invoice response after navigating to another invoice', async () => {
    let resolveFirst!: (value: InvoiceDetail) => void;
    const second = { ...issuedInvoice, id: 'inv-2', invoiceNumber: 'INV-AUDIT-SECOND' };
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path === '/api/invoices/inv-1') return new Promise((resolve) => { resolveFirst = resolve; });
      return Promise.resolve(second);
    });
    const user = userEvent.setup();
    renderWithNavigation();
    await user.click(screen.getByRole('link', { name: 'Open second invoice' }));
    await screen.findByText(second.invoiceNumber);
    await act(async () => { resolveFirst(issuedInvoice); });
    expect(screen.getByText(second.invoiceNumber)).toBeInTheDocument();
    expect(screen.queryByText(issuedInvoice.invoiceNumber)).not.toBeInTheDocument();
  });

  it('does not replace the current invoice receipt with a late previous lookup', async () => {
    let resolveFirstReceipt!: (value: unknown) => void;
    const paid = { ...issuedInvoice, paymentStatus: 'paid', amountPaid: 100, amountDue: 0 };
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.startsWith('/api/receipts?invoiceId=inv-1')) return new Promise((resolve) => { resolveFirstReceipt = resolve; });
      if (path.startsWith('/api/receipts?invoiceId=inv-2')) return Promise.resolve({ results: [{ id: 'receipt-second' }] });
      if (path === '/api/invoices/inv-2') return Promise.resolve({ ...paid, id: 'inv-2', invoiceNumber: 'INV-AUDIT-SECOND' });
      return Promise.resolve(paid);
    });
    const user = userEvent.setup();
    renderWithNavigation();
    await screen.findByText(issuedInvoice.invoiceNumber);
    await user.click(screen.getByRole('link', { name: 'Open second invoice' }));
    expect(await screen.findByRole('link', { name: 'View / send receipt' })).toHaveAttribute('href', '/receipts/receipt-second');
    await act(async () => { resolveFirstReceipt({ results: [{ id: 'receipt-first' }] }); });
    expect(screen.getByRole('link', { name: 'View / send receipt' })).toHaveAttribute('href', '/receipts/receipt-second');
  });

  it('shows a receipt lookup failure and retries only that read without recording another payment', async () => {
    const paid = { ...issuedInvoice, paymentStatus: 'paid', amountPaid: 100, amountDue: 0 };
    let receiptReads = 0;
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.startsWith('/api/receipts')) {
        receiptReads += 1;
        return receiptReads === 1
          ? Promise.reject(new ApiError(503, 'Temporary receipt lookup failure.'))
          : Promise.resolve({ results: [{ id: 'receipt-recovered' }] });
      }
      return Promise.resolve(paid);
    });
    const user = userEvent.setup();
    renderDetail();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the receipt');
    await user.click(screen.getByRole('button', { name: 'Retry receipt lookup' }));
    expect(await screen.findByRole('link', { name: 'View / send receipt' })).toHaveAttribute('href', '/receipts/receipt-recovered');
    expect(screen.queryByRole('button', { name: 'Retry receipt lookup' })).not.toBeInTheDocument();
    expect(authFetchMock.mock.calls.filter(([path]) => path === '/api/invoices/inv-1')).toHaveLength(1);
    expect(authFetchMock.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true);
  });

  it('distinguishes a successful empty receipt lookup from a failure and lets the owner check again', async () => {
    const paid = { ...issuedInvoice, paymentStatus: 'paid', amountPaid: 100, amountDue: 0 };
    mockRouteBasedFetch(paid);
    const user = userEvent.setup();
    renderDetail();
    expect(await screen.findByText('No receipt is linked to this invoice yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    mockRouteBasedFetch(paid, [], [{ id: 'receipt-ready' }]);
    await user.click(screen.getByRole('button', { name: 'Check for receipt' }));
    expect(await screen.findByRole('link', { name: 'View / send receipt' })).toHaveAttribute('href', '/receipts/receipt-ready');
  });
});


describe('InvoiceDetailPage — unavailable history', () => {
  beforeEach(() => { authFetchMock.mockReset(); authFetchBlobMock.mockReset(); });

  it('shows a retryable history error without inventing an empty history or reloading the invoice', async () => {
    let historyCalls = 0;
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=events')) {
        historyCalls += 1;
        return historyCalls === 1 ? Promise.reject(new ApiError(503, 'Unavailable'))
          : Promise.resolve({ results: [{ id: 'evt-sent', eventType: 'sent', createdAt: '2026-10-18T12:00:00Z' }] });
      }
      return Promise.resolve(issuedInvoice);
    });
    const user = userEvent.setup(); renderDetail();
    expect(await screen.findByText(/could not load invoice history/i)).toBeInTheDocument();
    expect(screen.queryByText('No history yet.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'INV-2026-000001' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry history' }));
    await waitFor(() => expect(screen.queryByText(/could not load invoice history/i)).not.toBeInTheDocument());
    expect(historyCalls).toBe(2);
    expect(authFetchMock.mock.calls.filter(([path]) => path === '/api/invoices/inv-1')).toHaveLength(1);
    expect(screen.queryByText('No history yet.')).not.toBeInTheDocument();
  });

  it('ignores an old invoice history response after navigation', async () => {
    let resolveOld!: (value: unknown) => void;
    const oldHistory = new Promise(resolve => { resolveOld = resolve; });
    authFetchMock.mockImplementation((path: string) => {
      if (path === '/api/invoices/inv-1?action=events') return oldHistory;
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      return Promise.resolve(path.endsWith('inv-2')
        ? { ...issuedInvoice, id: 'inv-2', invoiceNumber: 'INV-AUDIT-SECOND' } : issuedInvoice);
    });
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/invoices/inv-1']}>
      <Link to="/invoices/inv-2">Open second invoice</Link>
      <Routes><Route path="/invoices/:id" element={<InvoiceDetailPage />} /></Routes>
    </MemoryRouter>);
    await screen.findByRole('heading', { name: 'INV-2026-000001' });
    await user.click(screen.getByRole('link', { name: 'Open second invoice' }));
    await screen.findByRole('heading', { name: 'INV-AUDIT-SECOND' });
    await act(async () => resolveOld({ results: [{ id: 'old-sent', eventType: 'sent', createdAt: '2026-10-18T12:00:00Z' }] }));
    expect(screen.getByText('No history yet.')).toBeInTheDocument();
    expect(screen.queryByText('Sent')).not.toBeInTheDocument();
  });});


describe('InvoiceDetailPage — issued booking payment review', () => {
  it('keeps the booking payment review visible after issue without recording a second payment', async () => {
    authFetchMock.mockReset();
    authFetchBlobMock.mockReset();
    authFetchMock.mockImplementation((path: string) => {
      if (path.includes('action=journey')) return Promise.resolve({ journey: { paid_pence: 10000, refunded_pence: 0 }, payments: [{ kind: 'manual_balance', amount_pence: 10000 }] });
      if (path.includes('action=events')) return Promise.resolve({ results: [] });
      if (path.startsWith('/api/receipts')) return Promise.resolve({ results: [] });
      return Promise.resolve({ ...issuedInvoice, bookingId: 'fixture-linked-booking' });
    });
    renderDetail();
    expect(await screen.findByText('Booking payment record')).toBeInTheDocument();
    expect(screen.getByText('Invoice payment record')).toBeInTheDocument();
    expect(screen.getByText('Invoice amount due').nextElementSibling).toHaveTextContent('£100.00');
    expect(screen.getByRole('link', { name: 'Review booking payments' })).toHaveAttribute('href', '/bookings/fixture-linked-booking');
    expect(authFetchMock.mock.calls.every((call) => !call[1]?.method || call[1].method === 'GET')).toBe(true);
  });
});
