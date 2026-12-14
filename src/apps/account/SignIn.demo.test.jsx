// Sign-in in the client demo (docs/DEMO.md): same two steps, test accounts
// listed with "Use this account", no Turnstile, the code filled in, and the
// role's own app afterwards. A real client shows none of this.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import AuthProvider from '../../lib/auth/AuthProvider.jsx';
import SignIn from './SignIn.jsx';
import { fakeAuthClient } from '../testAuth.js';

afterEach(() => cleanup());

const ACCOUNTS = [
  { key: 'delegate', home: '/account/', email: 'delegate@demo.afrilink', label: 'Delegate', description: 'Thandi Mokoena: tickets.' },
  { key: 'events', home: '/admin/', email: 'events@demo.afrilink', label: 'Event team', description: 'Naledi Dlamini: console.' },
];

function demoClient() {
  const c = fakeAuthClient();
  return { ...c, demo: { code: '123456', accounts: ACCOUNTS } };
}

function setup({ client = demoClient(), search = '' } = {}) {
  const getCaptchaToken = vi.fn(async () => 'turnstile');
  const navigate = vi.fn();
  const utils = render(
    <AuthProvider client={client}>
      <SignIn getCaptchaToken={getCaptchaToken} navigate={navigate} search={search} />
    </AuthProvider>
  );
  return { ...utils, client, getCaptchaToken, navigate };
}

describe('SignIn in the demo', () => {
  it('lists the test accounts; "Use this account" sends a code without Turnstile and fills in the demo code', async () => {
    const { client, getCaptchaToken, container } = setup();
    expect(await screen.findByRole('heading', { name: 'Test accounts' })).toBeTruthy();
    const violations = (await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations.map((v) => v.id);
    expect(violations).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Use this account: Event team' }));
    expect(await screen.findByRole('heading', { name: 'Enter your code' })).toBeTruthy();
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'events@demo.afrilink', options: { captchaToken: 'demo', shouldCreateUser: true } });
    expect(getCaptchaToken).not.toHaveBeenCalled();
    expect(screen.getByLabelText('6-digit code').value).toBe('123456');
    expect(screen.getByText(/No email is sent in the demo/)).toBeTruthy();
  });

  it('signs in and lands on the role\'s app when there is no ?next', async () => {
    const { client, navigate } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Use this account: Event team' }));
    fireEvent.submit(await screen.findByRole('form', { name: 'Enter your code' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/admin/'));
    expect(client.auth.verifyOtp).toHaveBeenCalledWith({ email: 'events@demo.afrilink', token: '123456', type: 'email', options: { captchaToken: 'demo' } });
  });

  it('keeps an explicit ?next', async () => {
    const { navigate } = setup({ search: '?next=%2Faccount%2Fprofile' });
    fireEvent.click(await screen.findByRole('button', { name: 'Use this account: Event team' }));
    fireEvent.submit(await screen.findByRole('form', { name: 'Enter your code' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/profile'));
  });

  it('refuses an address that is not a test account, without sending', async () => {
    const { client } = setup();
    await screen.findByRole('heading', { name: 'Test accounts' });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'someone@example.com' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Sign in with your email' }));
    expect(await screen.findByText('This is the demo. Use one of the test accounts below.')).toBeTruthy();
    expect(client.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it('a real client shows no test accounts', async () => {
    setup({ client: fakeAuthClient() });
    await screen.findByRole('heading', { name: 'Sign in with your email' });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('heading', { name: 'Test accounts' })).toBeNull();
  });
});
