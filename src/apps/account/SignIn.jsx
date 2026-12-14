// @ts-check
// Sign-in at /account/sign-in (E01-REQ-01, E01-REQ-03..05; AD-5, INV-14).
// Step 1: email → an invisible Turnstile token → signInWithOtp (Supabase
// emails a 6-digit code, no link). Step 2: the code → verifyOtp → back to the
// page that sent the person here (`?next=`, same-site portal paths only).
// Turnstile never shows a puzzle; if it fails, nothing is sent and an Alert
// says so. Each send and each verify asks for a fresh single-use token.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, TextInput } from '../../ui/index.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { loadAuthConfig } from '../../lib/auth/config.js';
import { createTurnstile } from '../../lib/auth/turnstile.js';
import { safeNext } from '../../lib/auth/safeNext.js';
import { withBase } from '../../lib/paths';
import { EMAIL_PATTERN, isRateLimited, signInCopy } from './signInCopy.js';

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

  const [step, setStep] = useState(/** @type {'email' | 'code'} */ ('email'));
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState(/** @type {string | null} */ (null));
  const [alert, setAlert] = useState(/** @type {{ tone: 'danger' | 'success', text: string } | null} */ (null));
  const [busy, setBusy] = useState(/** @type {null | 'send' | 'verify' | 'resend'} */ (null));
  const emailRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const codeRef = useRef(/** @type {HTMLInputElement | null} */ (null));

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
      captchaToken = await captcha();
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

  const onSubmitEmail = async (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    setAlert(null);
    if (!EMAIL_PATTERN.test(address)) {
      setFieldError(signInCopy.emailInvalid);
      emailRef.current?.focus();
      return;
    }
    setFieldError(null);
    setBusy('send');
    try {
      if (await sendCode(address)) {
        setEmail(address);
        setCode('');
        setStep('code');
      }
    } catch {
      setAlert({ tone: 'danger', text: signInCopy.sendFailed });
    } finally {
      setBusy(null);
    }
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
        captchaToken = await captcha();
      } catch {
        setAlert({ tone: 'danger', text: signInCopy.captchaFailedVerify });
        return;
      }
      const client = await auth.getClient();
      const { error } = await client.auth.verifyOtp({ email, token, type: 'email', options: { captchaToken } });
      if (error) {
        setAlert({ tone: 'danger', text: isRateLimited(error) ? signInCopy.rateLimited : signInCopy.codeWrong });
        return;
      }
      go(withBase(next));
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
        setCode('');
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
