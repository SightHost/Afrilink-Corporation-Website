// A sample tax-invoice snapshot, shaped like the `documents` row AD-12 plans.
// Supplier street address and VAT number are PLACEHOLDERS: the repo holds no
// real values, and they will come from the `settings` table at issue time.

import { vatFromGross } from '../../worker/pdf/money.js';

const RATE_BP = 1500;

function line(description, quantity, unitGrossCents) {
  const gross = quantity * unitGrossCents;
  // AD-13: VAT is stored per ticket and summed, so compute per unit.
  const vat = quantity * vatFromGross(unitGrossCents, RATE_BP);
  return { description, quantity, unit_gross_cents: unitGrossCents, gross_cents: gross, vat_cents: vat, vat_rate_bp: RATE_BP };
}

const lines = [
  line('Africa Mining & Infrastructure Summit 2027 – Delegate pass (2 days), Sandton Convention Centre', 4, 245000),
  line('Pre-summit workshop: Financing critical-minerals projects', 1, 115000),
];

export const sampleInvoice = {
  kind: 'tax_invoice',
  number: 'INV-000123',
  issued_at: '2026-12-14T08:30:00Z',
  order_ref: 'ORD-7F3K9Q',
  payment_ref: 'PF 1234567',
  supplier: {
    legal_name: 'Afrilink Corporation (Pty) Ltd',
    registration_number: '2001/014920/07',
    vat_number: '4000000000 (PLACEHOLDER)',
    address_lines: ['[Placeholder street address]', 'Sandton, Johannesburg, 2196', 'South Africa'],
  },
  buyer: {
    name: 'Ndlovu Engineering (Pty) Ltd',
    is_vat_vendor: true,
    vat_number: '4111111111',
    address_lines: ['12 Example Road, Rosebank', 'Johannesburg, 2196', 'South Africa'],
  },
  lines,
  totals: {
    gross_cents: lines.reduce((s, l) => s + l.gross_cents, 0),
    vat_cents: lines.reduce((s, l) => s + l.vat_cents, 0),
  },
};
