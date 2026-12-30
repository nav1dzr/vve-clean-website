export interface QuotationItem {
  description: string;
  quantity: number;
  unitPence: number | null;
  discountPence?: number;
}

export interface QuotationOption {
  name: string;
  items: QuotationItem[];
}

export interface QuotationDocument {
  customerName: string;
  customerEmail: string;
  address: string;
  billingName?: string;
  billingAddress?: string;
  billingEmail?: string;
  paymentTerms?: string;
  service: string;
  scope: string;
  exclusions: string;
  terms: string;
  validUntil: string;
  options: QuotationOption[];
}

export type QuotationStatus = 'draft' | 'issued' | 'sending' | 'sent' | 'send_uncertain' | 'accepted' | 'superseded';

export interface Quotation {
  id: string;
  reference: string;
  bookingId: string | null;
  bookingRef: string | null;
  requestId: string | null;
  status: QuotationStatus;
  revision: number;
  document: QuotationDocument;
  createdAt: string;
  issuedAt: string | null;
  sentAt: string | null;
  canCreateInvoice?: boolean;
  acceptedOption: number | null;
  revisedFromId: string | null;
  revisedToId?: string;
}

export interface QuotationList {
  quotations: Quotation[];
  page: number;
  hasMore: boolean;
}
