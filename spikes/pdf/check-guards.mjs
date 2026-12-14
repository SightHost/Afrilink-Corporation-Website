// Spike S3: the renderer refuses snapshots that miss SARS fields.
//   node spikes/pdf/check-guards.mjs
import assert from 'node:assert/strict';
import { renderTaxDocument } from '../../worker/pdf/tax-invoice.js';
import { vatFromGross, formatCents } from '../../worker/pdf/money.js';
import { sampleInvoice } from './sample-invoice.js';

const clone = () => structuredClone(sampleInvoice);

// Over R5,000 without a buyer address: refused.
const noAddr = clone();
delete noAddr.buyer.address_lines;
await assert.rejects(renderTaxDocument(noAddr), /buyer\.address_lines/);

// VAT vendor without a VAT number: refused.
const noVat = clone();
delete noVat.buyer.vat_number;
await assert.rejects(renderTaxDocument(noVat), /buyer\.vat_number/);

// Totals that do not equal the lines: refused.
const badTotal = clone();
badTotal.totals.gross_cents += 1;
await assert.rejects(renderTaxDocument(badTotal), /totals\.gross_cents/);

// Under R5,000, name only: accepted.
const small = clone();
small.lines = [small.lines[1]];
small.totals = { gross_cents: small.lines[0].gross_cents, vat_cents: small.lines[0].vat_cents };
small.buyer = { name: 'Thandi Mokoena' };
assert.ok((await renderTaxDocument(small)).length > 1000);

// Credit note variant renders.
const cn = clone();
Object.assign(cn, { kind: 'credit_note', number: 'CN-000124', credits_number: 'INV-000123' });
assert.ok((await renderTaxDocument(cn)).length > 1000);

// AD-13 money rules.
assert.equal(vatFromGross(245000, 1500), 31957);
assert.equal(vatFromGross(115000, 1500), 15000);
assert.equal(formatCents(1095000), 'R 10 950.00');
assert.equal(formatCents(-5), '-R 0.05');
console.log('guards ok');
