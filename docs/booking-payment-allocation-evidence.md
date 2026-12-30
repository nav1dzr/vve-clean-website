# Booking payment checks · 23 December 2026

**Local verification only. Keep booking-to-invoice matching disabled.** No deployment setting, payment integration, migration or live record changed. The receipt privacy change from `75a497f` is already present in this working copy.

## Results

All 27 checks in `scripts/validate-booking-invoice-allocation-db.mjs` passed on a fresh, password-protected PostgreSQL 18 cluster bound to localhost. It used synthetic records and separate sessions for competing operations. The cluster was stopped after testing. Eight CRM test files passed 183 checks covering access, feature gating, preview decisions, corrections, invoice integrity, receipts and PDF generation.

| Scenario | Observed result |
| --- | --- |
| One matching balance | A completed booking with a £30 deposit and £120 balance produced one invoice credit and one receipt. The £150 booking ledger stayed unchanged. A no-deposit fixture also settled once. |
| Retries, competing staff actions and rollback | Replaying an operation returned the original records. Concurrent allocations and a concurrent ordinary payment could only settle the invoice once. Simulated receipt and audit errors rolled the credit back. |
| Customer documents | The test rendered invoice and receipt PDFs in memory using the saved rows. Both retained the invoice number. The receipt showed its own number and £0.00 due. Neither exposed the operator, review note, booking UUID, payment, allocation or operation identifiers. |
| Ordinary invoice bank correction | Reversing a mistaken £35 entry restored the £120 balance, kept the operator and reason and logged one reversal even after retry. £40 then £80 settled the invoice. The extra penny in an overpayment attempt was rejected. |
| Partial or split booking balance | A short payment or two payments totalling the exact £120 due were held for review. Neither case created an allocation or receipt. |
| Refund before or after allocation | A prior refund blocked allocation. After allocation the fixture modelled a £15 refund on £150 already received. The ledger net fell to £135. The booking entered payment review while the invoice remained paid and the original receipt remained in place. A second allocation was blocked. |

## Release holds

- Ordinary invoice payment reversal does not correct an allocated credit. The database rejects changes to that credit and its booking source. Corrections to allocated payments and post-allocation refunds still need an attributed reconciliation process covering the issued invoice and receipt. The refund test models saved ledger state without contacting a payment provider.
- Split and partial booking allocations require manual review. The tests prove the hold and do not establish support for allocating those amounts.
- Compare the deployed migration history with `20261103120000_booking_invoice_payment_allocations.sql` before considering release. The privacy patch updated that migration in place. An installation with an older definition needs a separately reviewed forward change. Do not replay historical migrations or regenerate existing receipts automatically.
