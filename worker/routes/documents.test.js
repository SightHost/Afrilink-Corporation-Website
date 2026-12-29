// Tax invoices end to end through the Worker (E02 story 3, E02-REQ-35..49):
// issue at payment, render once, the buyer's email with a signed link, the
// signed-in read, the result-page link and the billing address rule. Supabase
// (PostgREST and Storage), PayFast and Resend are the in-memory fake in
// worker/test/fake-backend.js, which mirrors 20261217000000_e02_documents.sql.
// The SQL itself (gapless counter under concurrency, immutability per role,
// tax rate by date) is checked by supabase/tests/e02_documents_test.sql.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index.js';
import { renderDocuments } from '../jobs/render-documents.js';
import { signLink } from '../lib/signed-link.js';
import { accessToken, bearer, createBackend, env, IDS, USERS, vatOf } from '../test/fake-backend.js';
import { ITN_HEADERS, itnBody, payBody, run, runScheduled, VALID_CHECKOUT } from '../test/helpers.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ADDRESS = { line1: '12 Example Road', line2: 'Rosebank', city: 'Johannesburg', postalCode: '2196' };

/**
 * Hold, name the delegates and pay through the PayFast ITN.
 * @param {object} [o]
 * @param {ReturnType<typeof createBackend>} [o.b]
 * @param {Record<string, unknown>} [o.buyer]
 * @param {number} [o.ticketTypeId]
 * @param {number} [o.quantity]
 * @param {string} [o.pfPaymentId]
 * @param {boolean} [o.silent] mock console.log (the handler logs one line per notice)
 */
async function paidOrder({ b = createBackend(), buyer = {}, ticketTypeId = 10, quantity = 1, pfPaymentId = 'pf-inv-1' } = {}) {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const h = await run(worker, b, { method: 'POST', path: '/api/checkout', body: { ...VALID_CHECKOUT, lines: [{ ticketTypeId, quantity }] } });
  expect(h.status).toBe(200);
  const orderId = h.json.orderId;
  const emails = Array.from({ length: quantity }, (_, i) => `delegate${i + 1}@example.com`);
  const p = await run(worker, b, { method: 'POST', path: `/api/checkout/${orderId}/pay`, body: payBody({ ticketTypeId, emails, buyer }) });
  expect(p.status).toBe(200);
  const amount = (h.json.totalCents / 100).toFixed(2);
  const r = await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ orderId, pfPaymentId, amount }), headers: ITN_HEADERS });
  expect(r.status).toBe(200);
  return { b, orderId, receiptKey: p.json.receiptKey, totalCents: h.json.totalCents };
}

const invoiceOf = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ orderId) =>
  /** @type {NonNullable<ReturnType<typeof b.db.documents.find>>} */ (b.db.documents.find((d) => d.order_id === orderId));

/** Run the render job directly against the fake. */
async function runRender(/** @type {ReturnType<typeof createBackend>} */ b) {
  vi.stubGlobal('fetch', b.fetch);
  try {
    return await renderDocuments(/** @type {any} */ (env));
  } finally {
    vi.unstubAllGlobals();
  }
}

const pdfText = (/** @type {Uint8Array} */ bytes) => new TextDecoder('latin1').decode(bytes.slice(0, 5));

describe('one tax invoice per payment (E02-REQ-35..39)', () => {
  it('issues INV-000001 with the payment, snapshotting supplier, buyer, lines, VAT and totals', async () => {
    const { b, orderId } = await paidOrder({ quantity: 2 });
    expect(b.db.documents).toHaveLength(1);
    const doc = invoiceOf(b, orderId);
    expect(doc).toMatchObject({
      kind: 'tax_invoice',
      number: 'INV-000001',
      payment_id: b.db.payments[0].id,
      vat_rate_bp: 1500,
      supplier: { legal_name: 'Afrilink Test (Pty) Ltd', vat_number: '4000000000', address_lines: ['1 Test Street', 'Sandton, 2196'] },
      buyer: { name: 'Naledi van der Merwe', email: 'naledi@example.com', address_lines: null, vat_number: null, is_vat_vendor: false },
      gross_cents: 70000,
      vat_cents: 2 * vatOf(35000),
    });
    // One line per order line; its totals are the sum of its tickets (AD-13)
    expect(doc.lines).toEqual([
      { description: 'General — Tech Summit', quantity: 2, unit_gross_cents: 35000, gross_cents: 70000, vat_cents: 2 * vatOf(35000), vat_rate_bp: 1500 },
    ]);
    expect(b.db.payments[0].result.invoice_id).toBe(doc.id);
  });

  it('numbers the next payment INV-000002 and a replayed notice issues nothing more', async () => {
    const b = createBackend();
    const first = await paidOrder({ b, pfPaymentId: 'pf-a' });
    const second = await paidOrder({ b, pfPaymentId: 'pf-b' });
    await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ orderId: second.orderId, pfPaymentId: 'pf-b', amount: '350.00' }), headers: ITN_HEADERS });
    expect(b.db.documents.map((d) => d.number)).toEqual(['INV-000001', 'INV-000002']);
    expect(invoiceOf(b, first.orderId).number).toBe('INV-000001');
    expect(b.db.document_counters).toEqual([{ series: 'tax', last_number: 2 }]);
  });
});

describe('billing details (E02-REQ-40, 41)', () => {
  /** A one-ticket order of exactly `cents`. */
  const holdOf = async (/** @type {number} */ cents) => {
    const b = createBackend();
    /** @type {any} */ (b.db.ticket_types.find((t) => t.id === 10)).price_cents = cents;
    const h = await run(worker, b, { method: 'POST', path: '/api/checkout', body: { ...VALID_CHECKOUT, lines: [{ ticketTypeId: 10, quantity: 1 }] } });
    expect(h.json.totalCents).toBe(cents);
    return { b, orderId: h.json.orderId };
  };
  const pay = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ orderId, buyer = {}) =>
    run(worker, b, { method: 'POST', path: `/api/checkout/${orderId}/pay`, body: payBody({ emails: ['d@example.com'], buyer }) });

  it('refuses an order of R 5 000,01 without a billing address, and takes it with one', async () => {
    const { b, orderId } = await holdOf(500001);
    const refused = await pay(b, orderId);
    expect(refused.status).toBe(400);
    expect(refused.json.error.code).toBe('BILLING_ADDRESS_REQUIRED');
    expect(refused.json.error.message).toMatch(/billing address/);
    expect(b.db.orders.find((o) => o.id === orderId)?.buyer_email).toBeNull();

    const ok = await pay(b, orderId, { billingAddress: ADDRESS, vatNumber: '4123 456 789' });
    expect(ok.status).toBe(200);
    expect(b.db.orders.find((o) => o.id === orderId)).toMatchObject({
      billing_address: { line1: '12 Example Road', line2: 'Rosebank', city: 'Johannesburg', postal_code: '2196' },
      buyer_vat_number: '4123456789',
    });
  });

  it('does not ask for an address at exactly R 5 000,00', async () => {
    const { b, orderId } = await holdOf(500000);
    expect((await pay(b, orderId)).status).toBe(200);
  });

  it.each([
    ['a VAT number that is not 10 digits starting with 4', { vatNumber: '1234567890' }],
    ['an address with no city', { billingAddress: { ...ADDRESS, city: ' ' } }],
    ['an address with no street line', { billingAddress: { ...ADDRESS, line1: '' } }],
  ])('refuses %s with INVALID_BILLING_DETAILS', async (_label, buyer) => {
    const { b, orderId } = await holdOf(35000);
    const r = await pay(b, orderId, buyer);
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_BILLING_DETAILS');
  });

  it('refuses an unknown buyer field at the edge', async () => {
    const { b, orderId } = await holdOf(35000);
    const r = await pay(b, orderId, { billingAddress: { ...ADDRESS, country: 'ZA' } });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_REQUEST');
  });

  it('puts the address and VAT number on the invoice of an order above R 5 000,00, and its PDF is stored', async () => {
    // 3 × Delegate at the early-bird price: R 7 500,00
    const { b, orderId } = await paidOrder({ ticketTypeId: 13, quantity: 3, buyer: { billingAddress: ADDRESS, vatNumber: '4123456789' } });
    const doc = invoiceOf(b, orderId);
    expect(doc.gross_cents).toBe(750000);
    expect(doc.buyer).toMatchObject({
      address_lines: ['12 Example Road', 'Rosebank', 'Johannesburg 2196'],
      vat_number: '4123456789',
      is_vat_vendor: true,
    });
    expect(b.db.document_renders).toEqual([expect.objectContaining({ document_id: doc.id, status: 'stored' })]);
  });
});

describe('render job (E02-REQ-42..44)', () => {
  it('renders from the snapshot and stores the PDF once, in the private bucket', async () => {
    const { b, orderId } = await paidOrder();
    const doc = invoiceOf(b, orderId);
    const path = `tax_invoice/${doc.id}.pdf`;
    expect([...b.storage.keys()]).toEqual([`documents/${path}`]);
    const bytes = b.storage.get(`documents/${path}`);
    expect(pdfText(bytes)).toBe('%PDF-');
    expect(b.db.document_renders).toEqual([
      expect.objectContaining({ document_id: doc.id, status: 'stored', storage_path: path, size_bytes: bytes.byteLength, missing: [] }),
    ]);
    // Uploaded with upsert off: Storage itself would refuse a second write
    expect(b.storageUploads).toEqual([{ key: `documents/${path}`, upsert: 'false', status: 200 }]);

    // Run again, twice: nothing is pending, nothing is uploaded, nothing is queued
    expect(await runRender(b)).toEqual({ pending: 0, stored: 0, refused: 0, errors: 0 });
    await runScheduled(worker, b);
    expect(b.storageUploads).toHaveLength(1);
    expect(b.storage.get(`documents/${path}`)).toBe(bytes);
    expect(b.db.document_renders).toHaveLength(1);
    expect(b.db.email_outbox.filter((o) => o.template === 'tax-invoice')).toHaveLength(1);
  });

  it('keeps the stored PDF when an earlier run stored it but died before recording it', async () => {
    const { b, orderId } = await paidOrder();
    const doc = invoiceOf(b, orderId);
    const key = `documents/tax_invoice/${doc.id}.pdf`;
    const original = b.storage.get(key);
    // The record and the email never happened
    b.db.document_renders.length = 0;
    b.db.email_outbox = b.db.email_outbox.filter((o) => o.template !== 'tax-invoice');

    expect(await runRender(b)).toEqual({ pending: 1, stored: 1, refused: 0, errors: 0 });
    expect(b.storageUploads.map((u) => u.status)).toEqual([200, 409]);
    expect(b.storage.get(key)).toBe(original); // never overwritten
    expect(b.db.document_renders).toEqual([expect.objectContaining({ document_id: doc.id, status: 'stored', size_bytes: original.byteLength })]);
    expect(b.db.email_outbox.filter((o) => o.template === 'tax-invoice')).toHaveLength(1);
  });

  it('leaves the invoice pending when Storage fails, and stores it on the next run', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, orderId } = await paidOrder({ b: createBackend({ storageUploadFailures: 1 }) });
    const doc = invoiceOf(b, orderId);
    expect(b.db.document_renders).toHaveLength(0);
    expect(b.storage.size).toBe(0);
    expect(errors.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(
      expect.objectContaining({ job: 'document-render', code: 'INVOICE_RENDER_FAILED', number: 'INV-000001' })
    );

    await runScheduled(worker, b);
    expect(b.db.document_renders).toEqual([expect.objectContaining({ document_id: doc.id, status: 'stored' })]);
    expect(b.emails.filter((e) => /Tax invoice INV-000001/.test(e.subject))).toHaveLength(1);
  });

  it('stores no PDF when the supplier VAT number is missing, and the console warns naming the invoice', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    /** @type {any} */ (b.db.settings.find((s) => s.key === 'supplier_details')).value = { legal_name: 'Afrilink Test (Pty) Ltd', vat_number: ' ', address: '1 Test Street' };
    const { orderId } = await paidOrder({ b });
    const doc = invoiceOf(b, orderId);

    // The payment still went through and the invoice has its number
    expect(b.db.orders.find((o) => o.id === orderId)?.status).toBe('paid');
    expect(doc.number).toBe('INV-000001');
    // ...but nothing was stored, uploaded or emailed about it
    expect(b.storage.size).toBe(0);
    expect(b.storageUploads).toHaveLength(0);
    expect(b.db.document_renders).toEqual([
      expect.objectContaining({ document_id: doc.id, status: 'refused', storage_path: null, missing: ['supplier.vat_number'] }),
    ]);
    expect(b.db.email_outbox.filter((o) => o.template === 'tax-invoice')).toHaveLength(0);
    expect(errors.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(
      expect.objectContaining({ job: 'document-render', code: 'INVOICE_RENDER_REFUSED', number: 'INV-000001', missing: ['supplier.vat_number'] })
    );

    // A refused invoice is not tried again
    await runScheduled(worker, b);
    expect(b.db.document_renders).toHaveLength(1);
    expect(b.storage.size).toBe(0);

    // The console job panel names it (E02-REQ-44)
    const status = await run(worker, b, {
      method: 'GET',
      path: '/api/admin/ops-status',
      headers: { 'Cf-Access-Jwt-Assertion': await accessToken(), Authorization: await bearer({ sub: USERS.ADMIN }) },
    });
    expect(status.status).toBe(200);
    expect(status.json.refusedInvoices).toEqual(['INV-000001']);
    expect(status.json.warnings).toContainEqual({
      code: 'INVOICE_RENDER_REFUSED',
      message: 'Tax invoice INV-000001 has no PDF: a required tax field is missing. The buyer has not been sent it.',
    });

    // The signed link and the result page have nothing to open
    const link = await run(worker, b, { method: 'GET', path: await signLink(env.LINK_SIGNING_SECRET, { id: doc.id }) });
    expect(link.status).toBe(404);
  });

  it('writes its heartbeat and logs ids and numbers only, never the buyer', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b } = await paidOrder();
    expect(b.db.job_heartbeats.find((h) => h.job === 'document-render')?.details).toMatchObject({ pending: 1, stored: 1, ok: true });
    const lines = log.mock.calls.map(([l]) => String(l)).join('\n');
    expect(lines).toContain('INVOICE_STORED');
    expect(lines).not.toMatch(/naledi|van der Merwe|sig=/i);
  });
});

describe('the buyer’s email and its signed link (E02-REQ-45, 46)', () => {
  it('queues one email to the buyer with a signed link that opens the PDF without sign-in, and attaches nothing', async () => {
    const { b, orderId } = await paidOrder();
    const doc = invoiceOf(b, orderId);
    const rows = b.db.email_outbox.filter((o) => o.template === 'tax-invoice');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipient: 'naledi@example.com', order_id: orderId, dedupe_key: `tax-invoice:${doc.id}`, status: 'sent' });

    const sent = b.emails.filter((e) => e.subject === 'Tax invoice INV-000001 from Afrilink Events');
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(['naledi@example.com']);
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].html).toContain('R 350,00');

    const href = /href="(https:\/\/afrilinkcorp\.test\/api\/links\/documents\/[^"]+)"/.exec(sent[0].html)?.[1].replace(/&amp;/g, '&');
    expect(href).toBeTruthy();
    const url = new URL(/** @type {string} */ (href));
    expect(sent[0].text).toContain(url.pathname + url.search);
    // 90 days from now, give or take the test's run time
    const days = (Number(url.searchParams.get('exp')) * 1000 - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThanOrEqual(90);

    // No Authorization header: the link is the authority
    vi.stubGlobal('fetch', b.fetch);
    const res = await worker.fetch(new Request(`https://afrilinkcorp.test${url.pathname}${url.search}`), /** @type {any} */ (env), /** @type {any} */ ({ waitUntil() {} }));
    vi.unstubAllGlobals();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('inline; filename="INV-000001.pdf"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = new Uint8Array(await res.arrayBuffer());
    expect(pdfText(body)).toBe('%PDF-');
    expect(body.byteLength).toBe(b.db.document_renders[0].size_bytes);
  });

  it('refuses an expired link and a tampered link, each with 403', async () => {
    const { b, orderId } = await paidOrder();
    const doc = invoiceOf(b, orderId);
    const expired = await run(worker, b, { method: 'GET', path: await signLink(env.LINK_SIGNING_SECRET, { id: doc.id, ttlSeconds: 60, now: Date.now() - 2 * 60 * 1000 }) });
    expect(expired.status).toBe(403);
    expect(expired.json.error.code).toBe('LINK_EXPIRED');

    const good = await signLink(env.LINK_SIGNING_SECRET, { id: doc.id });
    const otherId = await run(worker, b, { method: 'GET', path: good.replace(doc.id, IDS.UNKNOWN) });
    expect(otherId.status).toBe(403);
    expect(otherId.json.error.code).toBe('LINK_INVALID');
    expect(otherId.text).not.toContain('%PDF');
  });
});

describe('GET /api/documents/:id (E02-REQ-47, 48)', () => {
  /** USERS.DELEGATE's linked delegate record (sipho@example.com) is the buyer. */
  const boughtBySipho = () => paidOrder({ buyer: { firstName: 'Sipho', lastName: 'Dlamini', email: 'sipho@example.com' } });
  const get = async (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ id, /** @type {string | null} */ sub) =>
    run(worker, b, { method: 'GET', path: `/api/documents/${id}`, headers: sub ? { Authorization: await bearer({ sub }) } : {} });

  it('gives the signed-in buyer a short-lived signed URL, read with their own session', async () => {
    const { b, orderId } = await boughtBySipho();
    const doc = invoiceOf(b, orderId);
    const before = b.calls.length;
    const r = await get(b, doc.id, USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      id: doc.id,
      number: 'INV-000001',
      kind: 'tax_invoice',
      sizeBytes: b.db.document_renders[0].size_bytes,
      url: `https://test-project.supabase.co/storage/v1/object/sign/documents/tax_invoice/${doc.id}.pdf?token=fake-signed-60s`,
      expiresIn: 60,
    });
    // Never the secret key (AD-3): every Supabase call ran as the caller
    const mine = b.calls.slice(before).filter((c) => c.url.startsWith('https://test-project.supabase.co/') && !c.url.includes('/auth/v1/'));
    expect(mine.length).toBeGreaterThanOrEqual(3);
    for (const c of mine) expect(c.headers.apikey).toBe(env.SUPABASE_PUBLISHABLE_KEY);
  });

  it('lets finance open it too', async () => {
    const { b, orderId } = await boughtBySipho();
    const r = await get(b, invoiceOf(b, orderId).id, USERS.FINANCE);
    expect(r.status).toBe(200);
    expect(r.json.url).toContain('/object/sign/documents/');
  });

  it.each([
    ['another signed-in user', USERS.PLAIN],
    ['check-in staff', USERS.CHECKIN],
  ])('refuses %s with 403 and no URL', async (_label, sub) => {
    const { b, orderId } = await boughtBySipho();
    const r = await get(b, invoiceOf(b, orderId).id, sub);
    expect(r.status).toBe(403);
    expect(r.json).toEqual({ error: { code: 'FORBIDDEN', message: "This document isn't on your account." } });
  });

  it('answers an unknown id exactly like someone else’s document', async () => {
    const { b } = await boughtBySipho();
    const r = await get(b, IDS.UNKNOWN, USERS.DELEGATE);
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('FORBIDDEN');
  });

  it('refuses a caller who is not signed in with 401', async () => {
    const { b, orderId } = await boughtBySipho();
    const r = await get(b, invoiceOf(b, orderId).id, null);
    expect(r.status).toBe(401);
  });

  it('says 409 DOCUMENT_NOT_READY while the PDF is not stored yet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, orderId } = await paidOrder({ b: createBackend({ storageUploadFailures: 1 }), buyer: { firstName: 'Sipho', lastName: 'Dlamini', email: 'sipho@example.com' } });
    const r = await get(b, invoiceOf(b, orderId).id, USERS.DELEGATE);
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('DOCUMENT_NOT_READY');
  });
});

describe('GET /api/orders/:id/invoice (E02-REQ-49)', () => {
  const get = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ orderId, /** @type {string | null} */ key) =>
    run(worker, b, { method: 'GET', path: `/api/orders/${orderId}/invoice${key === null ? '' : `?key=${encodeURIComponent(key)}`}` });

  it('gives the browser that paid a link that opens the invoice PDF', async () => {
    const { b, orderId, receiptKey } = await paidOrder();
    expect(receiptKey).toMatch(/^\d+\.[A-Za-z0-9_-]{43}$/);
    const r = await get(b, orderId, receiptKey);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({ status: 'ready', number: 'INV-000001', url: expect.stringMatching(/^\/api\/links\/documents\//), sizeBytes: b.db.document_renders[0].size_bytes });
    const pdf = await run(worker, b, { method: 'GET', path: r.json.url });
    expect(pdf.status).toBe(200);
    expect(pdf.contentType).toBe('application/pdf');
  });

  it('refuses anyone who only knows the order id, or holds another order’s key', async () => {
    const b = createBackend();
    const mine = await paidOrder({ b, pfPaymentId: 'pf-k1' });
    const theirs = await paidOrder({ b, pfPaymentId: 'pf-k2' });
    for (const key of [null, '', 'abc', `${mine.receiptKey}x`, theirs.receiptKey]) {
      const r = await get(b, mine.orderId, key);
      expect(r.status).toBe(403);
      expect(r.json.error.code).toBe('FORBIDDEN');
      expect(r.text).not.toContain('INV-');
    }
    // The public order read still says nothing about the invoice
    const order = await run(worker, b, { method: 'GET', path: `/api/orders/${mine.orderId}` });
    expect(order.text).not.toMatch(/INV-|invoice|links\/documents/i);
  });

  it('a receipt key cannot be replayed as a document link', async () => {
    const { b, orderId, receiptKey } = await paidOrder();
    const [exp, sig] = receiptKey.split('.');
    const r = await run(worker, b, { method: 'GET', path: `/api/links/documents/${invoiceOf(b, orderId).id}?exp=${exp}&sig=${sig}` });
    expect(r.status).toBe(403);
  });

  it('says unavailable, not pending, when the invoice was refused (it is never retried)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    /** @type {any} */ (b.db.settings.find((s) => s.key === 'supplier_details')).value = { legal_name: 'Afrilink Test (Pty) Ltd', vat_number: '', address: '1 Test Street' };
    const { orderId, receiptKey } = await paidOrder({ b });
    expect(b.db.document_renders).toEqual([expect.objectContaining({ status: 'refused' })]);
    const r = await get(b, orderId, receiptKey);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ status: 'unavailable' });
  });

  it('the render job stops taking invoices once its time is up, leaving the rest pending', async () => {
    const b = createBackend();
    const { orderId } = await paidOrder({ b });
    // Forget the render, then run with no time left: nothing is taken
    b.db.document_renders.length = 0;
    vi.stubGlobal('fetch', b.fetch);
    try {
      expect(await renderDocuments(/** @type {any} */ (env), { deadlineMs: 0 })).toEqual({ pending: 1, stored: 0, refused: 0, errors: 0 });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(b.db.document_renders).toHaveLength(0);
    expect(invoiceOf(b, orderId).number).toBe('INV-000001');
  });

  it('says pending until the PDF is stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, orderId, receiptKey } = await paidOrder({ b: createBackend({ storageUploadFailures: 1 }) });
    expect((await get(b, orderId, receiptKey)).json).toEqual({ status: 'pending' });
    await runScheduled(worker, b);
    expect((await get(b, orderId, receiptKey)).json.status).toBe('ready');
  });
});
