// Invisible Turnstile (AD-5): a fresh token per call, rejection on error or
// timeout, and the explicit execute mode.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTurnstile } from './turnstile.js';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

/** A stand-in for window.turnstile; `behave` decides what each execute does. */
function fakeApi(behave = (opts, n) => opts.callback(`token-${n}`)) {
  let opts;
  let n = 0;
  const api = {
    render: vi.fn((_el, o) => {
      opts = o;
      return 'widget-1';
    }),
    execute: vi.fn(() => {
      n += 1;
      queueMicrotask(() => behave(opts, n));
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
  return api;
}

describe('createTurnstile', () => {
  it('renders once in execute mode and resolves a fresh token per call', async () => {
    const api = fakeApi();
    const ts = createTurnstile({ siteKey: 'site-key', loader: async () => api });
    expect(await ts.getToken()).toBe('token-1');
    expect(await ts.getToken()).toBe('token-2');
    expect(api.render).toHaveBeenCalledTimes(1);
    expect(api.render.mock.calls[0][1]).toMatchObject({ sitekey: 'site-key', execution: 'execute', appearance: 'interaction-only' });
    expect(api.reset).toHaveBeenCalledTimes(1); // before the second execute
    expect(api.execute).toHaveBeenCalledTimes(2);
    await ts.remove();
    expect(api.remove).toHaveBeenCalledWith('widget-1');
    expect(document.querySelector('[data-turnstile]')).toBeNull();
  });

  it('rejects on a widget error', async () => {
    const ts = createTurnstile({ siteKey: 'k', loader: async () => fakeApi((o) => o['error-callback']()) });
    await expect(ts.getToken()).rejects.toThrow('TURNSTILE_ERROR');
  });

  it('rejects after the timeout when no token arrives', async () => {
    vi.useFakeTimers();
    const ts = createTurnstile({ siteKey: 'k', timeoutMs: 20_000, loader: async () => fakeApi(() => {}) });
    const p = ts.getToken();
    const assertion = expect(p).rejects.toThrow('TURNSTILE_TIMEOUT');
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;
  });

  it('rejects when the script cannot load', async () => {
    const ts = createTurnstile({ siteKey: 'k', loader: async () => Promise.reject(new Error('TURNSTILE_UNAVAILABLE')) });
    await expect(ts.getToken()).rejects.toThrow('TURNSTILE_UNAVAILABLE');
  });

  it('rejects when there is no site key', async () => {
    const loader = vi.fn();
    await expect(createTurnstile({ siteKey: '', loader }).getToken()).rejects.toThrow('TURNSTILE_NOT_CONFIGURED');
    expect(loader).not.toHaveBeenCalled();
  });
});
