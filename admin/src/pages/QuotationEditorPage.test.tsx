import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import QuotationEditorPage from './QuotationEditorPage';
import QuotationListPage from './QuotationListPage';
import { ApiError } from '../lib/authFetch';
import type { Quotation, QuotationDocument } from '../types/quotation';

const { fetchMock, blobMock } = vi.hoisted(() => ({ fetchMock: vi.fn(), blobMock: vi.fn() }));
vi.mock('../lib/authFetch', () => ({
  authFetch: (...args: unknown[]) => fetchMock(...args), authFetchBlob: (...args: unknown[]) => blobMock(...args),
  ApiError: class ApiError extends Error { constructor(public status: number, message: string) { super(message); } },
}));

const doc: QuotationDocument = {
  customerName: 'Example Facilities', customerEmail: 'office@example.invalid',
  address: 'Sample House', service: 'Commercial carpet cleaning', scope: 'One meeting room',
  exclusions: '', terms: '', validUntil: '2099-01-10', options: [{ name: 'Option A', items: [{ description: 'Meeting room', quantity: 1, unitPence: 14950 }] }],
};
const sample: Quotation = {
  id: 'q-1', reference: 'Q-000001', status: 'draft', revision: 2, document: doc, bookingId: 'b-1', bookingRef: 'EXAMPLE', requestId: null,
  createdAt: '2026-12-13T10:00:00Z', issuedAt: null, sentAt: null, acceptedOption: null, revisedFromId: null,
};
const detail = '/api/search?resource=quotations&id=q-1';
const renderRoute = (route: string) => render(<MemoryRouter initialEntries={[route]}><Routes>
  <Route path="/quotations" element={<QuotationListPage />} />
  <Route path="/quotations/new" element={<QuotationEditorPage />} />
  <Route path="/quotations/:id" element={<QuotationEditorPage />} />
</Routes></MemoryRouter>);
const body = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);
beforeEach(() => { fetchMock.mockReset(); blobMock.mockReset(); });

describe('CRM quotations', () => {
  it.each([['bookingId', 'b-1'], ['requestId', 'r-1']])('prefills %s without creating or sending anything on open', async (key, value) => {
    fetchMock.mockResolvedValue({ document: doc });
    renderRoute('/quotations/new?' + key + '=' + value);
    expect(await screen.findByLabelText('Customer or company')).toHaveValue('Example Facilities');
    expect(screen.getByLabelText('Property address')).toHaveValue('Sample House');
    expect(screen.getByText('£149.50')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/search?resource=quotations&defaults=1&' + key + '=' + value);
  });

  it('saves the accounts contact and one discount per line without replacing the site details', async () => {
    fetchMock.mockResolvedValueOnce({ document: doc }).mockResolvedValue({ quotation: sample });
    renderRoute('/quotations/new');
    fireEvent.change(await screen.findByLabelText('Quantity'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Line discount (£)'), { target: { value: '10.05' } });
    fireEvent.change(screen.getByLabelText('Bill to'), { target: { value: 'Example accounts' } });
    fireEvent.change(screen.getByLabelText('Accounts email'), { target: { value: 'billing@example.invalid' } });
    expect(screen.getByText('£288.95')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByRole('heading', { name: 'Q-000001' });
    expect(body(fetchMock.mock.calls[1]).document).toMatchObject({
      customerName: 'Example Facilities', address: 'Sample House', billingName: 'Example accounts',
      billingEmail: 'billing@example.invalid', options: [{ items: [{ quantity: 2, unitPence: 14950, discountPence: 1005 }] }],
    });
  });

  it('saves edited source details and missing prices without inventing a total, then opens the saved draft', async () => {
    fetchMock.mockResolvedValueOnce({ document: doc }).mockResolvedValue({ quotation: sample });
    renderRoute('/quotations/new?bookingId=b-1');
    fireEvent.change(await screen.findByLabelText('Customer or company'), { target: { value: 'Example Property Ltd' } });
    fireEvent.change(screen.getByLabelText('Unit price (£)'), { target: { value: '' } });
    expect(screen.getByText('Awaiting price')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByRole('heading', { name: 'Q-000001' });
    const create = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(body(create!)).toMatchObject({ bookingId: 'b-1', operationId: expect.any(String), document: {
      customerName: 'Example Property Ltd', options: [{ items: [{ unitPence: null }] }],
    } });
    expect(fetchMock).toHaveBeenCalledWith(detail);
  });

  it('looks up the original draft after a timed out first save without creating another', async () => {
    fetchMock.mockResolvedValueOnce({ document: doc }).mockRejectedValueOnce(new ApiError(0, 'Could not reach the server.'))
      .mockResolvedValue({ quotation: sample });
    renderRoute('/quotations/new');
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    const lookup = await screen.findByRole('button', { name: 'Check saved draft' });
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    const operation = body(fetchMock.mock.calls[1]).operationId;
    fireEvent.click(lookup);
    await screen.findByRole('heading', { name: 'Q-000001' });
    expect(fetchMock).toHaveBeenCalledWith('/api/search?resource=quotations&id=' + operation);
    expect(fetchMock.mock.calls.filter(([, opt]) => opt?.method === 'POST')).toHaveLength(1);
  });

  it('offers a new revision for expired quotations and leaves the original document intact', async () => {
    const old = { ...sample, status: 'sent', document: { ...doc, validUntil: '2020-01-01' } };
    const replacement = { ...sample, id: 'q-2', reference: 'Q-000002', revisedFromId: sample.id };
    fetchMock.mockResolvedValueOnce({ quotation: old }).mockResolvedValue({ quotation: replacement });
    renderRoute('/quotations/q-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Create revised draft' }));
    expect(screen.queryByRole('button', { name: 'Record acceptance' })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create revised draft' }));
    await screen.findByRole('heading', { name: 'Q-000002' });
    expect(screen.getByRole('link', { name: 'View previous version' })).toHaveAttribute('href', '/quotations/q-1');
  });

  it('keeps alternative options separately priced and sends an integer number of pence', async () => {
    fetchMock.mockResolvedValue({ quotation: sample });
    renderRoute('/quotations/q-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Add alternative option' }));
    const opt = within(screen.getByRole('region', { name: 'Pricing option 2' }));
    fireEvent.change(opt.getByLabelText('Description'), { target: { value: 'Entire office' } });
    fireEvent.change(opt.getByLabelText('Quantity'), { target: { value: '2.5' } });
    fireEvent.change(opt.getByLabelText('Unit price (£)'), { target: { value: '10.25' } });
    expect(opt.getByText('£25.63')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Issue quotation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(true));
    const update = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PATCH');
    expect(body(update!)).toMatchObject({ revision: 2, document: { options: [doc.options[0], { name: 'Option B', items: [{ quantity: 2.5, unitPence: 1025 }] }] } });
  });

  it('issues separately from sending and requires a specific recipient confirmation to email', async () => {
    const issued = { ...sample, status: 'issued', revision: 3, issuedAt: '2026-12-13T12:00:00Z' };
    fetchMock.mockResolvedValueOnce({ quotation: sample }).mockResolvedValueOnce({ quotation: issued })
      .mockResolvedValueOnce({ quotation: { ...issued, revision: 4, status: 'sent', sentAt: issued.issuedAt } });
    renderRoute('/quotations/q-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Issue quotation' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Issue quotation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Email quotation' }));
    expect(within(screen.getByRole('dialog')).getByText(doc.customerEmail)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Email quotation' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and send' }));
    expect(await screen.findByText('Quotation emailed.')).toBeVisible();
    expect(body(fetchMock.mock.calls[fetchMock.mock.calls.length - 1])).toEqual({ action: 'send', revision: 3, confirmedRecipient: doc.customerEmail });
    expect(screen.queryByRole('button', { name: 'Email quotation' })).not.toBeInTheDocument();
  });

  it('requires the staff member to select the accepted option before opening an invoice draft', async () => {
    const issued = { ...sample, status: 'sent', document: { ...doc, options: [doc.options[0], { ...doc.options[0], name: 'Option B' }] } };
    fetchMock.mockResolvedValueOnce({ quotation: issued }).mockResolvedValueOnce({ quotation: { ...issued, status: 'accepted', acceptedOption: 1, canCreateInvoice: true } });
    renderRoute('/quotations/q-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Record acceptance' }));
    const dialog = within(screen.getByRole('dialog'));
    const confirm = dialog.getByRole('button', { name: 'Record acceptance' });
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByLabelText('Accepted option'), { target: { value: '1' } });
    fireEvent.click(confirm);
    expect(await screen.findByRole('link', { name: 'Open invoice draft' })).toHaveAttribute('href', '/invoices/new?quotationId=q-1');
    expect(body(fetchMock.mock.calls[fetchMock.mock.calls.length - 1])).toEqual({ action: 'record_acceptance', revision: 2, acceptedOption: 1 });
  });

  it('preserves staff edits on a revision conflict and asks before reloading', async () => {
    fetchMock.mockResolvedValueOnce({ quotation: sample }).mockRejectedValueOnce(new ApiError(409, 'Changed by another staff member.'));
    renderRoute('/quotations/q-1');
    fireEvent.change(await screen.findByLabelText('Included work'), { target: { value: 'Clean both meeting rooms' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Changed by another staff member.');
    expect(screen.getByLabelText('Included work')).toHaveValue('Clean both meeting rooms');
    fireEvent.click(screen.getByRole('button', { name: 'Reload quotation' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(fetchMock.mock.calls).toHaveLength(2);
  });

  it('opens and downloads the same authenticated PDF and uses the official filename', async () => {
    fetchMock.mockResolvedValue({ quotation: { ...sample, status: 'issued' } });
    blobMock.mockResolvedValue(new Blob(['sample'], { type: 'application/pdf' }));
    const OriginalURL = URL;
    vi.stubGlobal('URL', class extends OriginalURL {
      static createObjectURL = vi.fn(() => 'blob:sample');
      static revokeObjectURL = vi.fn();
    });
    try {
      const { unmount } = renderRoute('/quotations/q-1');
      fireEvent.click(await screen.findByRole('button', { name: 'Prepare PDF preview' }));
      expect(await screen.findByRole('link', { name: 'Open PDF preview' })).toHaveAttribute('href', 'blob:sample');
      expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', 'Q-000001.pdf');
      expect(blobMock).toHaveBeenCalledWith(detail + '&format=pdf&revision=2');
      unmount();
    } finally { vi.unstubAllGlobals(); }
  });

  it('shows expired quotations and the accepted option price on the list', async () => {
    fetchMock.mockResolvedValue({ quotations: [
      { ...sample, status: 'sent', document: { ...doc, validUntil: '2001-05-04' } },
      { ...sample, id: 'q-2', status: 'accepted', acceptedOption: 1, document: {
        ...doc, options: [...doc.options, { name: 'Other', items: [{ description: 'Rooms', quantity: 2, unitPence: 12525, discountPence: 1005 }] }],
      } },
    ], page: 1, hasMore: false });
    renderRoute('/quotations?requestId=r-1');
    expect(await screen.findByText('Expired 4 May 2001')).toBeVisible();
    expect(screen.getByText('£240.45')).toBeVisible();
  });

  it('filters by originating request and keeps that filter when paginating', async () => {
    fetchMock.mockResolvedValue({ quotations: [sample], page: 1, hasMore: true });
    renderRoute('/quotations?requestId=r-1');
    expect(await screen.findByText(doc.customerName)).toBeVisible();
    expect(screen.getByRole('link', { name: 'New quotation for this request' })).toHaveAttribute('href', '/quotations/new?requestId=r-1');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/search?resource=quotations&requestId=r-1&page=2'));
  });
});
