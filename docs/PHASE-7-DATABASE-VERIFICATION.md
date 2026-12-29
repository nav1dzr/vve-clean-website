# Phase 7 database rehearsal · 29 December 2026

**Local, synthetic checks only.** No hosted database, real payments, customer data, email, Ads uploads or Calendar writes. Keep booking payment allocation disabled.

## Reproduce

Run `python tests/supabase/phase7Upgrade.py` using PostgreSQL 18 in a checkout containing `4b3797a`. Use `PGBIN` for a non-default PostgreSQL installation. The script starts a fresh, single-user database with no listening port. Its Supabase auth and storage schemas are stand-ins.

The rehearsal passed all 13 stages. It loaded 49 predecessor migrations including both admin migrations and the old allocation function, then applied the ten pending migrations and the new receipt upgrade. It checked an absent optional module, repeated upgrade, preservation of an existing receipt reference, restricted table and procedure access, private bucket flags, enquiry attribution, retention, public media, paid conversions and the quotation handover. The quotation fixture supplies the full staff record required by the earlier schema.

Separate local checks passed all five follow-up cases, 19 paid reporting cases and 27 booking-to-invoice allocation cases. The latter two payment test sets check different paths. The 19 reporting cases were also repeated inside the full upgrade rehearsal.

## Before any future rollout

1. Compare exact applied migration IDs and function definitions, including the two admin migrations. The candidate includes `20261213221400_crm_quotations.sql`, which sorts **before** the existing `20261216120000` measurement migration. A check based only on the latest timestamp misses quotations. Do not replay migrations or change history manually.
2. The historical allocation function in `4b3797a` copied a private external payment ID into new receipt references. The forward migration `20261229230600_private_allocation_receipt_reference.sql` updates only that recognised definition. It skips an absent module and the already-correct version. Other definitions, incomplete installations or client-accessible functions require review. No prior receipts or feature flags change.
3. Before scheduling measurement maintenance, assess how many historical identifiers would be removed under the new retention rules. The tests exercised synthetic expiry only. Check hosted staff permissions, real bucket policies, private document access, existing media approvals and concurrent saves in a separate test environment.
4. Keep allocation disabled. A refund after allocation can leave the invoice paid and the original receipt intact even though the booking is in payment review. A business-approved correction process for invoice and receipt history is required before enabling matching. Never reverse or reissue an existing document based on this rehearsal.
