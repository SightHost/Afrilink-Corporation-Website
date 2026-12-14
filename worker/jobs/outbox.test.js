// Outbox drain (F0-REQ-09, F0-REQ-26, AD-14): one block per Matrix row.
// Supabase RPCs and Resend are the in-memory fake in worker/test/fake-backend.js,
// which mirrors the SQL rules (5-minute lease, 8 attempts, backoff).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drainOutbox, DRAIN_JOB } from './outbox.js';
import { kickOutbox } from './kick.js';
import { createBackend, env, IDS, SUPABASE_URL } from '../test/fake-backend.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MIN = 60 * 1000;
const FAST = { paceMs: 0 };

/** @param {ReturnType<typeof createBackend>} b */
const rpcCalls = (b, fn) => b.calls.filter((c) => c.url === `${SUPABASE_URL}/rest/v1/rpc/${fn}`);

let rowCounter = 0;
/** Put an outbox row straight into the fake table (as complete_order would). */
function enqueue(b, overrides = {}) {
  const row = {
    id: `bbbbbbbb-0000-4000-8000-${String(++rowCounter).padStart(12, '0')}`,
    template: 'ticket-confirmation',
    recipient: 'buyer@example.com',
    data: {
      order: { id: IDS.PENDING_ORDER, buyer_name: 'Thandi Nkosi', quantity: 1, amount_cents: 35000 },
      event: { title: 'Tech Summit', starts_at: '2027-03-14T07:00:00Z', venue: 'Hall A', city: 'Johannesburg' },
      ticket_type: { name: 'General' },
      tickets: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001' }],
    },
    order_id: IDS.PENDING_ORDER,
    status: 'pending',
    attempts: 0,
    next_attempt_at: new Date(Date.now() - 1000).toISOString(),
    claimed_at: null,
    sent_at: null,
    provider_id: null,
    last_error: null,
    created_at: new Date(Date.now() - 1000 + rowCounter).toISOString(),
    ...overrides,
  };
  b.db.email_outbox.push(row);
  return row;
}

/** Drain with fetch pointed at the fake backend. */
async function drain(b, opts = {}, envOverrides = {}) {
  vi.stubGlobal('fetch', b.fetch);
  try {
    return await drainOutbox({ ...env, ...envOverrides }, { ...FAST, ...opts });
  } finally {
    vi.unstubAllGlobals();
  }
}

/** "Time passes": make a backed-off row due now. */
const makeDue = (row) => (row.next_attempt_at = new Date(Date.now() - 1000).toISOString());

describe('drainOutbox: success path', () => {
  it('sends a pending row once with the row id as Idempotency-Key and marks it sent', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const row = enqueue(b);
    const summary = await drain(b);

    expect(summary).toMatchObject({ claimed: 1, sent: 1, retried: 0, failed: 0, unmarked: 0, skipped: null });
    expect(row).toMatchObject({ status: 'sent', attempts: 1, provider_id: 'email-1', last_error: null });
    expect(b.emails).toHaveLength(1);
    expect(b.emails[0]).toEqual({
      from: env.EVENTS_FROM_EMAIL,
      to: ['buyer@example.com'],
      subject: 'Your tickets: Tech Summit',
      html: expect.stringContaining('Hi Thandi Nkosi,'),
    });
    const { headers } = b.resendRequests[0];
    expect(headers['idempotency-key']).toBe(row.id);
    expect(headers['user-agent']).toBe('afrilink-portal');
    expect(headers.authorization).toBe(`Bearer ${env.RESEND_API_KEY}`);
    expect(Object.keys(b.resendRequests[0].body).sort()).toEqual(['from', 'html', 'subject', 'to']);
  });

  it('drains several rows oldest first, pacing between sends only', async () => {
    const b = createBackend();
    const rows = [enqueue(b), enqueue(b), enqueue(b, { recipient: 'third@example.com' })];
    const sleep = vi.fn(async () => {});
    const summary = await drain(b, { paceMs: 550, sleep, batchSize: 2 });
    expect(summary).toMatchObject({ claimed: 3, sent: 3 });
    expect(rows.every((r) => r.status === 'sent')).toBe(true);
    expect(b.resendRequests.map((r) => r.headers['idempotency-key'])).toEqual(rows.map((r) => r.id));
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(550);
    expect(rpcCalls(b, 'claim_outbox').map((c) => JSON.parse(c.body).p_batch)).toEqual([2, 2]);
  });

  it('claims nothing and still beats when the outbox is empty (F0-REQ-26)', async () => {
    const b = createBackend();
    const summary = await drain(b);
    expect(summary).toMatchObject({ claimed: 0, sent: 0 });
    expect(b.db.job_heartbeats).toEqual([{ job: DRAIN_JOB, last_beat_at: expect.any(String), details: expect.objectContaining({ ok: true, claimed: 0 }) }]);
  });

  it('skips rows that are not yet due', async () => {
    const b = createBackend();
    const row = enqueue(b, { next_attempt_at: new Date(Date.now() + 5 * MIN).toISOString() });
    await drain(b);
    expect(row.status).toBe('pending');
    expect(b.emails).toHaveLength(0);
  });

  it('stops at the deadline: claims only what fits in the time left', async () => {
    const b = createBackend();
    enqueue(b);
    const summary = await drain(b, { paceMs: 550, deadlineMs: 500 });
    expect(summary.claimed).toBe(0);
    expect(rpcCalls(b, 'claim_outbox')).toHaveLength(0);
    expect(b.db.job_heartbeats).toHaveLength(1);
  });
});

describe('drainOutbox: failures (F0-REQ-09)', () => {
  it('Resend 500 three times, then success: sent on attempt 4, one email, backoff each time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 3, status: 500, name: 'internal_server_error' } });
    const row = enqueue(b);

    for (const [attempt, backoffMin] of [[1, 1], [2, 2], [3, 4]]) {
      const before = Date.now();
      const summary = await drain(b);
      expect(summary).toMatchObject({ claimed: 1, retried: 1, sent: 0 });
      expect(row).toMatchObject({ status: 'pending', attempts: attempt, last_error: 'HTTP 500 internal_server_error' });
      const delay = Date.parse(row.next_attempt_at) - before;
      expect(delay).toBeGreaterThanOrEqual(backoffMin * MIN - 1000);
      expect(delay).toBeLessThanOrEqual(backoffMin * MIN + 5000);
      // Not due yet: a drain right now claims nothing
      expect((await drain(b)).claimed).toBe(0);
      makeDue(row);
    }

    const summary = await drain(b);
    expect(summary).toMatchObject({ claimed: 1, sent: 1 });
    expect(row).toMatchObject({ status: 'sent', attempts: 4, last_error: null });
    expect(b.emails).toHaveLength(1);
    expect(new Set(b.resendRequests.map((r) => r.headers['idempotency-key']))).toEqual(new Set([row.id]));
  });

  it('the 8th failure marks the row failed with the status and error name only; no 9th claim', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 99, status: 500, name: 'internal_server_error' } });
    const row = enqueue(b, { attempts: 7 });
    const summary = await drain(b);
    expect(summary).toMatchObject({ claimed: 1, failed: 1, retried: 0 });
    expect(row).toMatchObject({ status: 'failed', attempts: 8, last_error: 'HTTP 500 internal_server_error' });
    expect(row.last_error).not.toContain('@');

    row.next_attempt_at = new Date(Date.now() - 60 * MIN).toISOString();
    expect((await drain(b)).claimed).toBe(0);
    expect(b.resendRequests).toHaveLength(1);
    // Logs are one-line JSON without the recipient
    for (const [line] of log.mock.calls) {
      expect(() => JSON.parse(line)).not.toThrow();
      expect(line).not.toContain('@');
    }
  });

  it('a 422 from Resend fails the row at once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 1, status: 422, name: 'validation_error' } });
    const row = enqueue(b);
    const summary = await drain(b);
    expect(summary).toMatchObject({ failed: 1, retried: 0 });
    expect(row).toMatchObject({ status: 'failed', attempts: 1, last_error: 'HTTP 422 validation_error' });
  });

  it('a 429 is a retryable failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 1, status: 429, name: 'rate_limit_exceeded' } });
    const row = enqueue(b);
    await drain(b);
    expect(row).toMatchObject({ status: 'pending', attempts: 1, last_error: 'HTTP 429 rate_limit_exceeded' });
  });

  it('a network error is retryable with status 0', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { network: true, count: 1 } });
    const row = enqueue(b);
    await drain(b);
    expect(row).toMatchObject({ status: 'pending', attempts: 1, last_error: 'NETWORK_ERROR' });
  });

  it('an unknown template fails the row permanently without calling Resend', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const row = enqueue(b, { template: 'no-such-template' });
    const summary = await drain(b);
    expect(summary).toMatchObject({ failed: 1 });
    expect(row).toMatchObject({ status: 'failed', last_error: 'UNKNOWN_TEMPLATE' });
    expect(b.resendRequests).toHaveLength(0);
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ job: DRAIN_JOB, code: 'UNKNOWN_TEMPLATE', outboxId: row.id });
  });

  it('a template that cannot render is retried, not dropped', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const row = enqueue(b, { data: {} });
    await drain(b);
    expect(row).toMatchObject({ status: 'pending', attempts: 1, last_error: 'RENDER_ERROR' });
    expect(b.resendRequests).toHaveLength(0);
  });

  it('crash mid-drain: Resend accepted but mark_outbox_sent failed; after the lease the re-send delivers nothing new', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'mark_outbox_sent' });
    const row = enqueue(b);

    const first = await drain(b);
    expect(first).toMatchObject({ claimed: 1, sent: 0, unmarked: 1 });
    expect(row).toMatchObject({ status: 'sending', attempts: 1 });
    expect(b.emails).toHaveLength(1);

    // Lease still held: not claimed again
    expect((await drain(b)).claimed).toBe(0);

    // Lease (5 min) expires
    row.claimed_at = new Date(Date.now() - 6 * MIN).toISOString();
    const second = await drain(b);
    expect(second).toMatchObject({ claimed: 1, sent: 1 });
    expect(row).toMatchObject({ status: 'sent', attempts: 2, provider_id: 'email-1' });
    expect(b.resendRequests).toHaveLength(2);
    expect(b.resendRequests.map((r) => r.headers['idempotency-key'])).toEqual([row.id, row.id]);
    expect(b.emails).toHaveLength(1);
  });

  it('an expired lease on the 8th attempt fails the row instead of sending again', async () => {
    const b = createBackend();
    const row = enqueue(b, { status: 'sending', attempts: 8, claimed_at: new Date(Date.now() - 6 * MIN).toISOString() });
    const summary = await drain(b);
    expect(summary.claimed).toBe(0);
    expect(row).toMatchObject({ status: 'failed', last_error: 'LEASE_EXPIRED' });
    expect(b.resendRequests).toHaveLength(0);
  });

  it('a failed mark_outbox_failed is logged and counted, and the drain goes on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 1, status: 500 }, failRpcOnce: 'mark_outbox_failed' });
    const [r1, r2] = [enqueue(b), enqueue(b)];
    const summary = await drain(b);
    expect(summary).toMatchObject({ claimed: 2, unmarked: 1, sent: 1 });
    expect(r1.status).toBe('sending');
    expect(r2.status).toBe('sent');
  });
});

describe('drainOutbox: configuration and heartbeat (F0-REQ-09, F0-REQ-26)', () => {
  it('without RESEND_API_KEY claims nothing, logs once, and still beats', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const row = enqueue(b);
    const summary = await drain(b, {}, { RESEND_API_KEY: undefined });
    expect(summary.skipped).toBe('RESEND_NOT_CONFIGURED');
    expect(rpcCalls(b, 'claim_outbox')).toHaveLength(0);
    expect(row.status).toBe('pending');
    expect(b.db.job_heartbeats).toHaveLength(1);
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ job: DRAIN_JOB, code: 'RESEND_NOT_CONFIGURED' });
  });

  it('a heartbeat failure is logged, never thrown', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'record_heartbeat' });
    enqueue(b);
    const summary = await drain(b);
    expect(summary.sent).toBe(1);
    expect(b.db.job_heartbeats).toHaveLength(0);
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ job: DRAIN_JOB, code: 'HEARTBEAT_FAILED' });
  });

  it('a claim failure rejects the drain, and the heartbeat is still written', async () => {
    const b = createBackend({ failRpcOnce: 'claim_outbox' });
    await expect(drain(b)).rejects.toBeTruthy();
    expect(b.db.job_heartbeats).toEqual([expect.objectContaining({ job: DRAIN_JOB, details: expect.objectContaining({ ok: false }) })]);
  });

  it('every Supabase call uses the secret key (system context, AD-3)', async () => {
    const b = createBackend();
    enqueue(b);
    await drain(b);
    const calls = b.calls.filter((c) => c.url.startsWith(SUPABASE_URL));
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const c of calls) expect(c.headers.apikey).toBe(env.SUPABASE_SECRET_KEY);
  });
});

describe('kickOutbox (AD-14)', () => {
  it('runs a drain and resolves undefined', async () => {
    const b = createBackend();
    const row = enqueue(b);
    vi.stubGlobal('fetch', b.fetch);
    await expect(kickOutbox(env)).resolves.toBeUndefined();
    expect(row.status).toBe('sent');
  });

  it('claims at most 10 rows and beats as outbox-kick, leaving the outbox-drain heartbeat alone', async () => {
    const b = createBackend();
    const old = { job: DRAIN_JOB, last_beat_at: new Date(Date.now() - 61 * MIN).toISOString(), details: {} };
    b.db.job_heartbeats.push(old);
    enqueue(b);
    vi.stubGlobal('fetch', b.fetch);
    await kickOutbox(env);
    expect(rpcCalls(b, 'claim_outbox').map((c) => JSON.parse(c.body).p_batch)).toEqual([10]);
    expect(b.db.job_heartbeats.find((h) => h.job === DRAIN_JOB)).toBe(old);
    expect(b.db.job_heartbeats.map((h) => h.job).sort()).toEqual(['outbox-drain', 'outbox-kick']);
  });

  it('swallows and logs a failed drain', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'claim_outbox' });
    vi.stubGlobal('fetch', b.fetch);
    await expect(kickOutbox(env)).resolves.toBeUndefined();
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toContainEqual(expect.objectContaining({ job: 'outbox-kick', code: 'KICK_FAILED' }));
  });
});
