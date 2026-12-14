// Sign-in (E01-REQ-01, E01-REQ-03, E01-REQ-04, E01-REQ-05; INV-14):
// send a code, Turnstile failure sends nothing, wrong code and resend,
// success goes to a safe `next`, and axe finds no violations.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import SignIn from './SignIn.jsx';
import App from './App.jsx';
import { fakeAuthClient, jsonResponse, meBody, SESSION } from '../testAuth.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

HTMLCanvasElement.prototype.getContext = () => null;

const axeClean = async (node) => {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => v.id);
};

/** @param {{ client?: any, captcha?: () => Promise<string>, search?: string }} [o] */
function setup({ client = fakeAuthClient(), captcha, search = '?next=%2Fadmin%2F' } = {}) {
  let n = 0;
  const getCaptchaToken = vi.fn(captcha ?? (async () => `turnstile-token-${++n}`));
  const navigate = vi.fn();
  const utils = render(
    <AuthProvider client={client}>
      <SignIn getCaptchaToken={getCaptchaToken} navigate={navigate} search={search} />
    </AuthProvider>
  );
  return { ...utils, client, getCaptchaToken, navigate };
}

const typeEmail = async (value = 'Naledi@Example.com ') => {
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value } });
  fireEvent.submit(screen.getByRole('form', { name: 'Sign in with your email' }));
};

const typeCode = async (value) => {
  fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value } });
  fireEvent.submit(screen.getByRole('form', { name: 'Enter your code' }));
};

describe('SignIn: email step', () => {
  it('gets a Turnstile token, then calls signInWithOtp once and shows the code step (E01-REQ-01)', async () => {
    const { client, getCaptchaToken, container } = setup();
    expect(await axeClean(container)).toEqual([]);
    await typeEmail();
    expect(await screen.findByRole('heading', { name: 'Enter your code' })).toBeTruthy();
    expect(getCaptchaToken).toHaveBeenCalledTimes(1);
    expect(client.auth.signInWithOtp).toHaveBeenCalledTimes(1);
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'naledi@example.com',
      options: { captchaToken: 'turnstile-token-1', shouldCreateUser: true },
    });
    expect(screen.getByText('naledi@example.com')).toBeTruthy();
    expect(screen.getByText(/It expires in 10 minutes\./)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('6-digit code')));
    expect(await axeClean(container)).toEqual([]);
  });

  it.each([
    ['an error', async () => Promise.reject(new Error('TURNSTILE_ERROR'))],
    ['a timeout', async () => Promise.reject(new Error('TURNSTILE_TIMEOUT'))],
  ])('shows an Alert and never calls signInWithOtp when Turnstile gives %s (E01-REQ-03)', async (_label, captcha) => {
    const { client, container } = setup({ captcha });
    await typeEmail();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('no code was sent');
    expect(client.auth.signInWithOtp).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Sign in with your email' })).toBeTruthy();
    expect(await axeClean(container)).toEqual([]);
  });

  it('explains an invalid email next to the field, in text, without calling Turnstile or Supabase', async () => {
    const { client, getCaptchaToken } = setup();
    await typeEmail('not-an-email');
    const input = await screen.findByLabelText('Email address');
    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByText('Enter your email address, like name@example.com.')).toBeTruthy();
    expect(getCaptchaToken).not.toHaveBeenCalled();
    expect(client.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('says so when Supabase rate-limits the send', async () => {
    setup({ client: fakeAuthClient({ otpError: { status: 429, code: 'over_email_send_rate_limit', message: 'x' } }) });
    await typeEmail();
    expect((await screen.findByRole('alert')).textContent).toBe('Too many tries. Wait a minute, then try again.');
  });

  it('the email field has a visible label, the email autocomplete token and no placeholder-as-label', async () => {
    setup();
    const input = await screen.findByLabelText('Email address');
    expect(input.getAttribute('type')).toBe('email');
    expect(input.getAttribute('autocomplete')).toBe('email');
    expect(input.getAttribute('placeholder')).toBeNull();
  });
});

describe('SignIn: code step', () => {
  it('verifies a 6-digit code and goes to the safe next page (E01-REQ-04)', async () => {
    const { client, navigate } = setup();
    await typeEmail();
    await typeCode('123456');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/admin/'));
    expect(client.auth.verifyOtp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'naledi@example.com', token: '123456', type: 'email' })
    );
    // A fresh single-use Turnstile token for the verify as well
    expect(client.auth.verifyOtp.mock.calls[0][0].options.captchaToken).toBe('turnstile-token-2');
  });

  it.each([
    ['no next', ''],
    ['another site', '?next=https%3A%2F%2Fevil.example%2F'],
    ['a protocol-relative URL', '?next=%2F%2Fevil.example'],
    ['a public page', '?next=%2Fevents%2F'],
    ['the sign-in page itself', '?next=%2Faccount%2Fsign-in'],
  ])('goes to /account/ when there is %s', async (_label, search) => {
    const { navigate } = setup({ search });
    await typeEmail();
    await typeCode('123456');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/'));
  });

  it('says "That code is wrong or has expired." and sends a new code with a fresh token (E01-REQ-05)', async () => {
    const client = fakeAuthClient({ verifyError: [{ status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' }, null] });
    const { getCaptchaToken, navigate, container } = setup({ client });
    await typeEmail();
    await typeCode('000000');
    expect((await screen.findByRole('alert')).textContent).toBe('That code is wrong or has expired.');
    expect(navigate).not.toHaveBeenCalled();
    expect(await axeClean(container)).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByText('We sent a new code to naledi@example.com.')).toBeTruthy();
    expect(client.auth.signInWithOtp).toHaveBeenCalledTimes(2);
    const tokens = client.auth.signInWithOtp.mock.calls.map((c) => c[0].options.captchaToken);
    expect(new Set(tokens).size).toBe(2); // never reuses a token
    expect(getCaptchaToken).toHaveBeenCalledTimes(3); // send, verify, resend

    await typeCode('654321');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/admin/'));
  });

  it('asks for 6 digits before calling Supabase', async () => {
    const { client } = setup();
    await typeEmail();
    await typeCode('12');
    expect(await screen.findByText('Enter the 6 digits from the email.')).toBeTruthy();
    expect(client.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('does not verify when Turnstile fails at the code step', async () => {
    let calls = 0;
    const { client } = setup({ captcha: async () => (++calls === 1 ? 't1' : Promise.reject(new Error('TURNSTILE_TIMEOUT'))) });
    await typeEmail();
    await typeCode('123456');
    expect((await screen.findByRole('alert')).textContent).toContain("your code wasn't used");
    expect(client.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it('"Use a different email" goes back to the email step', async () => {
    setup();
    await typeEmail();
    fireEvent.click(await screen.findByRole('button', { name: 'Use a different email' }));
    expect(await screen.findByRole('heading', { name: 'Sign in with your email' })).toBeTruthy();
  });
});

describe('SignIn when already signed in', () => {
  it('goes straight to next', async () => {
    const client = fakeAuthClient({ session: SESSION });
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse(meBody())));
    const { navigate } = setup({ client, search: '?next=%2Fcheckin%2F' });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/checkin/'));
  });
});

describe('account App routes (wouter, base /account)', () => {
  it('renders the sign-in page at /account/sign-in', async () => {
    window.history.replaceState({}, '', '/account/sign-in?next=%2Fadmin%2F');
    render(<App authClient={fakeAuthClient()} getCaptchaToken={async () => 't'} navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Sign in to Afrilink' })).toBeTruthy();
    expect(await screen.findByLabelText('Email address')).toBeTruthy();
  });

  it('sends a signed-out visitor of /account/ to sign-in with next', async () => {
    window.history.replaceState({}, '', '/account/');
    const navigate = vi.fn();
    render(<App authClient={fakeAuthClient()} navigate={navigate} />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/sign-in?next=%2Faccount%2F'));
  });

  it('shows the signed-in home: email, empty tickets, the console link for staff, and sign out', async () => {
    window.history.replaceState({}, '', '/account/');
    vi.stubGlobal('fetch', vi.fn((url) =>
      jsonResponse(String(url) === '/api/me/tickets' ? { tickets: [] } : meBody({ access: { console: true, checkin: true, admin: false } }))));
    const client = fakeAuthClient({ session: SESSION });
    const navigate = vi.fn();
    const { container } = render(<App authClient={client} navigate={navigate} />);
    expect(await screen.findByText('naledi@example.com')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'No tickets yet.' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Organiser console' }).getAttribute('href')).toBe('/admin/');
    expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({ credentials: 'same-origin' }));
    const headers = fetch.mock.calls[0][1].headers;
    expect(headers.get('authorization')).toBe(`Bearer ${SESSION.access_token}`);
    expect(await axeClean(container)).toEqual([]);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/sign-in'));
    expect(client.auth.signOut).toHaveBeenCalled();
  });

  it('hides the console link from a delegate', async () => {
    window.history.replaceState({}, '', '/account/');
    vi.stubGlobal('fetch', vi.fn((url) =>
      jsonResponse(String(url) === '/api/me/tickets' ? { tickets: [] } : meBody({ roles: [{ role: 'delegate', eventId: null }] }))));
    render(<App authClient={fakeAuthClient({ session: SESSION })} navigate={vi.fn()} />);
    expect(await screen.findByText('naledi@example.com')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Organiser console' })).toBeNull();
  });
});
