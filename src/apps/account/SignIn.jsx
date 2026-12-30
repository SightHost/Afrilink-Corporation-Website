// @ts-check
// Sign-in at /account/sign-in (E01-REQ-01, E01-REQ-03..05; AD-5, INV-14).
// Step 1: email → an invisible Turnstile token → signInWithOtp (Supabase
// emails a 6-digit code, no link). Step 2: the code → verifyOtp → back to the
// page that sent the person here (`?next=`, same-site portal paths only).
// Turnstile never shows a puzzle; if it fails, nothing is sent and an Alert
// says so. Each send and each verify asks for a fresh single-use token.
// In the client demo (docs/DEMO.md) the auth client is the demo stand-in
// (`client.demo`): no Turnstile, the code is always the demo code, and the
// page lists the test accounts with a one-click "Use this account".
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, TextInput } from '../../ui/index.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { loadAuthConfig } from '../../lib/auth/config.js';
import { createTurnstile } from '../../lib/auth/turnstile.js';
import { safeNext } from '../../lib/auth/safeNext.js';
import { withBase } from '../../lib/paths';
import { EMAIL_PATTERN, isRateLimited, signInCopy } from './signInCopy.js';

/**
 * Only a refusal of the code itself says "wrong or expired": a network or
 * server failure says the check failed, so nobody requests new codes in vain.
 * @param {{ status?: number, code?: string }} error
 */
function verifyErrorText(error) {
  if (isRateLimited(error)) return signInCopy.rateLimited;
  if (error.code === 'captcha_failed') return signInCopy.captchaFailedVerify;
  if (!error.status || error.status >= 500) return signInCopy.verifyFailed;
  return signInCopy.codeWrong;
}

/**
 * A Turnstile token getter for this page: the real widget unless a test
 * passes its own.
 * @param {(() => Promise<string>) | undefined} injected
 */
function useCaptcha(injected) {
  const widget = useRef(/** @type {ReturnType<typeof createTurnstile> | null} */ (null));
  useEffect(
    () => () => {
      widget.current?.remove();
      widget.current = null;
    },
    []
  );
  return async () => {
    if (injected) return injected();
    if (!widget.current) {
      const { turnstileSiteKey } = await loadAuthConfig();
      widget.current = createTurnstile({ siteKey: turnstileSiteKey });
    }
    return widget.current.getToken();
  };
}

/**
 * The demo's test accounts, one per role (docs/DEMO.md).
 * @param {{ demo: import('../../lib/auth/demoClient.js').DemoInfo, busy: boolean, onUse: (email: string) => void }} props
 */
function DemoAccounts({ demo, busy, onUse }) {
  return (
    <Card as="section" padding="md" className="border border-border-subtle bg-surface-muted" aria-labelledby="demo-accounts-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="demo-accounts-heading" className="text-title-sm text-text">
          Test accounts
        </h2>
        <Badge tone="brand">Demo</Badge>
      </div>
      <p className="mt-2 text-body-sm text-text-secondary">
        This is the demo with sample data. Pick an account to sign in as that role; the code is always <strong className="font-semibold text-text">{demo.code}</strong>.
      </p>
      <ul className="mt-4 divide-y divide-border-subtle">
        {demo.accounts.map((a) => (
          <li key={a.email} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-text">{a.label}</p>
              <p className="break-all text-caption text-text-secondary">{a.email}</p>
              <p className="text-caption text-text-secondary">{a.description}</p>
            </div>
            <Button variant="outline" size="sm" onPress={() => onUse(a.email)} isDisabled={busy} aria-label={`Use this account: ${a.label}`}>
              Use this account
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** @param {string} search */
const nextFrom = (search) => safeNext(new URLSearchParams(search).get('next') ?? undefined);

/**
 * @param {{
 *   getCaptchaToken?: () => Promise<string>,
 *   navigate?: (url: string) => void,
 *   search?: string,
 * }} props all injectable for tests
 */
export default function SignIn({ getCaptchaToken, navigate, search }) {
  const auth = useAuth();
  const captcha = useCaptcha(getCaptchaToken);
  const go = useCallback((/** @type {string} */ url) => (navigate ? navigate(url) : window.location.assign(url)), [navigate]);
  const next = nextFrom(search ?? (typeof window === 'undefined' ? '' : window.location.search));
  const hasNext = new URLSearchParams(search ?? (typeof window === 'undefined' ? '' : window.location.search)).has('next');

  const [step, setStep] = useState(/** @type {'email' | 'code'} */ ('email'));
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState(/** @type {string | null} */ (null));
  const [alert, setAlert] = useState(/** @type {{ tone: 'danger' | 'success', text: string } | null} */ (null));
  const [busy, setBusy] = useState(/** @type {null | 'send' | 'verify' | 'resend'} */ (null));
  const emailRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const codeRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const [demo, setDemo] = useState(/** @type {import('../../lib/auth/demoClient.js').DemoInfo | null} */ (null));

  // The demo stand-in client carries the test accounts; a real client has none
  useEffect(() => {
    let live = true;
    auth
      .getClient()
      .then((c) => {
        if (live && c?.demo) setDemo(c.demo);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [auth]);

  /** A Turnstile token, or a placeholder in the demo (no bot check there). */
  const botToken = async () => (demo ? 'demo' : captcha());

  // Already signed in: go straight on (once)
  const left = useRef(false);
  useEffect(() => {
    if (auth.status !== 'signed-in' || left.current) return;
    left.current = true;
    go(withBase(next));
  }, [auth.status, go, next]);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  /** Ask Supabase to email a code. Returns true when it was sent. */
  const sendCode = async (/** @type {string} */ address) => {
    let captchaToken;
    try {
      captchaToken = await botToken();
    } catch {
      setAlert({ tone: 'danger', text: signInCopy.captchaFailed });
      return false;
    }
    const client = await auth.getClient();
    const { error } = await client.auth.signInWithOtp({ email: address, options: { captchaToken, shouldCreateUser: true } });
    if (error) {
      setAlert({ tone: 'danger', text: error.code === 'captcha_failed' ? signInCopy.captchaFailed : isRateLimited(error) ? signInCopy.rateLimited : signInCopy.sendFailed });
      return false;
    }
    return true;
  };

  /** Send a code to `raw` and move to the code step (prefilled in the demo). */
  const startWith = async (/** @type {string} */ raw) => {
    const address = raw.trim().toLowerCase();
    setAlert(null);
    if (!EMAIL_PATTERN.test(address)) {
      setFieldError(signInCopy.emailInvalid);
      emailRef.current?.focus();
      return;
    }
    if (demo && !demo.accounts.some((a) => a.email === address)) {
      setFieldError(signInCopy.demoOnly);
      emailRef.current?.focus();
      return;
    }
    setFieldError(null);
    setBusy('send');
    try {
      if (await sendCode(address)) {
        setEmail(address);
        setCode(demo ? demo.code : '');
        setStep('code');
      }
    } catch {
      setAlert({ tone: 'danger', text: signInCopy.sendFailed });
    } finally {
      setBusy(null);
    }
  };

  const onSubmitEmail = (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    return startWith(email);
  };

  const chooseAccount = (/** @type {string} */ address) => {
    setEmail(address);
    return startWith(address);
  };

  const onSubmitCode = async (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    const token = code.replace(/\s+/g, '');
    setAlert(null);
    if (!/^\d{6}$/.test(token)) {
      setFieldError(signInCopy.codeInvalid);
      codeRef.current?.focus();
      return;
    }
    setFieldError(null);
    setBusy('verify');
    try {
      let captchaToken;
      try {
        captchaToken = await botToken();
      } catch {
        setAlert({ tone: 'danger', text: signInCopy.captchaFailedVerify });
        return;
      }
      const client = await auth.getClient();
      const { error } = await client.auth.verifyOtp({ email, token, type: 'email', options: { captchaToken } });
      if (error) {
        setAlert({ tone: 'danger', text: verifyErrorText(error) });
        return;
      }
      // In the demo, a role account with no ?next lands on its own app
      const home = demo && !hasNext ? demo.accounts.find((a) => a.email === email)?.home : undefined;
      go(withBase(home ?? next));
    } catch {
      setAlert({ tone: 'danger', text: signInCopy.verifyFailed });
    } finally {
      setBusy(null);
    }
  };

  const onResend = async () => {
    setBusy('resend');
    setAlert(null);
    try {
      if (await sendCode(email)) {
        setCode(demo ? demo.code : '');
        setAlert({ tone: 'success', text: `We sent a new code to ${email}.` });
        codeRef.current?.focus();
      }
    } catch {
      setAlert({ tone: 'danger', text: signInCopy.sendFailed });
    } finally {
      setBusy(null);
    }
  };

  const onChangeEmail = () => {
    setStep('email');
    setAlert(null);
    setFieldError(null);
    setCode('');
  };

  const alertBox = alert && <Alert tone={alert.tone}>{alert.text}</Alert>;

  if (step === 'email') {
    return (
      <div className="space-y-8">
        <form onSubmit={onSubmitEmail} noValidate className="space-y-5" aria-labelledby="sign-in-heading">
          <h2 id="sign-in-heading" className="text-title-sm text-text">
            Sign in with your email
          </h2>
          <p className="text-body-app text-text-secondary">We'll email you a 6-digit code. There is no password.</p>
          {alertBox}
          <TextInput
            label="Email address"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(/** @type {string} */ v) => setEmail(v)}
            error={fieldError ?? undefined}
            inputRef={emailRef}
            validationBehavior="aria"
            isReadOnly={busy !== null}
          />
          <Button type="submit" loading={busy === 'send'} isDisabled={busy !== null}>
            Email me a code
          </Button>
        </form>
        {demo && <DemoAccounts demo={demo} busy={busy !== null} onUse={chooseAccount} />}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmitCode} noValidate className="space-y-5" aria-labelledby="code-heading">
      <h2 id="code-heading" className="text-title-sm text-text">
        Enter your code
      </h2>
      <p className="text-body-app text-text-secondary">
        We sent a 6-digit code to <strong className="font-semibold text-text">{email}</strong>. It expires in 10 minutes.
      </p>
      {demo && (
        <Alert tone="info" title="Demo sign-in">
          No email is sent in the demo. The code is always <strong className="font-semibold">{demo.code}</strong>; it is filled in for you.
        </Alert>
      )}
      {alertBox}
      <TextInput
        label="6-digit code"
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={6}
        value={code}
        onChange={(/** @type {string} */ v) => setCode(v.replace(/[^\d]/g, '').slice(0, 6))}
        error={fieldError ?? undefined}
        inputRef={codeRef}
        validationBehavior="aria"
        isReadOnly={busy !== null}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy === 'verify'} isDisabled={busy !== null}>
          Sign in
        </Button>
        <Button variant="ghost" onPress={onResend} loading={busy === 'resend'} isDisabled={busy !== null}>
          Send a new code
        </Button>
        <Button variant="link" onPress={onChangeEmail} isDisabled={busy !== null}>
          Use a different email
        </Button>
      </div>
    </form>
  );
}
