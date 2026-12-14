// Resend client (AD-14): a hung request times out as a retryable failure.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendEmail } from './resend.js';

afterEach(() => vi.unstubAllGlobals());

const MESSAGE = { idempotencyKey: 'row-1', from: 'a@test', to: ['b@test'], subject: 's', html: '<p>h</p>' };

describe('sendEmail timeout', () => {
  it('aborts a hung Resend call and reports a retryable TIMEOUT', async () => {
    /** @type {AbortSignal | undefined} */
    let seen;
    vi.stubGlobal('fetch', (_url, init) => {
      seen = init.signal;
      return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    });
    const result = await sendEmail({ RESEND_API_KEY: 're_test' }, MESSAGE, { timeoutMs: 20 });
    expect(seen).toBeInstanceOf(AbortSignal);
    expect(result).toEqual({ ok: false, status: 0, error: 'TIMEOUT', permanent: false });
  });

  it('reports other fetch failures as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    expect(await sendEmail({ RESEND_API_KEY: 're_test' }, MESSAGE)).toEqual({ ok: false, status: 0, error: 'NETWORK_ERROR', permanent: false });
  });
});
