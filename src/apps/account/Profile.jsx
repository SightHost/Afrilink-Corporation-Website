// @ts-check
// /account/profile (E01-REQ-19, INV-14): the person's own delegate details.
// Visible labels with autocomplete tokens; the email is read-only (AD-16).
// Errors are in text next to the field and in an Alert; a save confirms with
// "Your details are saved." No delegate record yet → a plain note.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Spinner, TextInput } from '../../ui/index.js';
import { apiFetch, ApiError } from '../../lib/api/client.js';
import { useAuth } from '../../lib/auth/useAuth.js';
import { NO_DETAILS_COPY } from './copy.js';

const EMPTY = { firstName: '', lastName: '', phone: '', jobTitle: '', company: '' };
const PHONE_RE = /^[0-9 +()-]{6,30}$/;

/** @param {typeof EMPTY} v */
function validate(v) {
  /** @type {Partial<Record<keyof typeof EMPTY, string>>} */
  const e = {};
  if (!v.firstName.trim()) e.firstName = 'Enter your first name.';
  else if (v.firstName.trim().length > 100) e.firstName = 'Use 100 characters or fewer.';
  if (!v.lastName.trim()) e.lastName = 'Enter your last name.';
  else if (v.lastName.trim().length > 100) e.lastName = 'Use 100 characters or fewer.';
  if (v.phone.trim() && !PHONE_RE.test(v.phone.trim())) e.phone = 'Use digits, spaces and + ( ) - only, like +27 82 000 0000.';
  if (v.jobTitle.trim().length > 120) e.jobTitle = 'Use 120 characters or fewer.';
  if (v.company.trim().length > 120) e.company = 'Use 120 characters or fewer.';
  return e;
}

/** @param {any} p */
const fromProfile = (p) => ({
  firstName: p.firstName ?? '',
  lastName: p.lastName ?? '',
  phone: p.phone ?? '',
  jobTitle: p.jobTitle ?? '',
  company: p.company ?? '',
});

export default function Profile() {
  const auth = useAuth();
  const userId = auth.me?.user.id ?? null;
  const [load, setLoad] = useState(/** @type {{ status: 'loading' } | { status: 'none' } | { status: 'error' } | { status: 'ready', email: string }} */ ({ status: 'loading' }));
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState(/** @type {ReturnType<typeof validate>} */ ({}));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(/** @type {{ tone: 'success' | 'danger', text: string } | null} */ (null));
  const [attempt, setAttempt] = useState(0);
  const firstRef = useRef(/** @type {HTMLInputElement | null} */ (null));

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    apiFetch('/api/me/profile', {}, { getAccessToken: auth.getAccessToken })
      .then((body) => {
        if (!live) return;
        if (!body?.profile) return setLoad({ status: 'none' });
        setValues(fromProfile(body.profile));
        setLoad({ status: 'ready', email: body.profile.email });
      })
      .catch(() => live && setLoad({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [userId, auth.getAccessToken, attempt]);

  if (load.status === 'loading') return <Spinner label="Loading your details" />;
  if (load.status === 'none') return <p className="text-body-app text-text">{NO_DETAILS_COPY}</p>;
  if (load.status === 'error') {
    return (
      <Alert
        tone="danger"
        title="We couldn't load your details."
        action={
          <Button variant="outline" size="sm" onPress={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        }
      >
        Check your connection, then try again.
      </Alert>
    );
  }

  const set = (/** @type {keyof typeof EMPTY} */ k) => (/** @type {string} */ v) => setValues((s) => ({ ...s, [k]: v }));

  const onSubmit = async (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    setResult(null);
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length) {
      setResult({ tone: 'danger', text: 'Check the fields marked below.' });
      if (found.firstName) firstRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const body = await apiFetch(
        '/api/me/profile',
        { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...values }) },
        { getAccessToken: auth.getAccessToken }
      );
      setValues(fromProfile(body.profile));
      setResult({ tone: 'success', text: 'Your details are saved.' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setResult({ tone: 'danger', text: NO_DETAILS_COPY });
      else setResult({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Your details were not saved. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby="profile-heading" className="max-w-[640px] space-y-5 rounded-card border border-border-subtle bg-surface p-6">
      <h2 id="profile-heading" className="text-title-sm text-text">
        Your details
      </h2>
      {result && (
        <Alert tone={result.tone} title={result.tone === 'success' ? undefined : 'Your details were not saved.'}>
          {result.text}
        </Alert>
      )}
      <div>
        <p className="mb-1.5 text-label text-text-secondary">Email address</p>
        <p className="text-body-app text-text">{load.email}</p>
        <p className="mt-1.5 text-body-sm text-text-muted">To change your email address, contact the Afrilink events team.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput label="First name" name="firstName" autoComplete="given-name" value={values.firstName} onChange={set('firstName')} error={errors.firstName} inputRef={firstRef} />
        <TextInput label="Last name" name="lastName" autoComplete="family-name" value={values.lastName} onChange={set('lastName')} error={errors.lastName} />
      </div>
      <TextInput label="Phone (optional)" name="phone" type="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} error={errors.phone} />
      <TextInput label="Job title (optional)" name="jobTitle" autoComplete="organization-title" value={values.jobTitle} onChange={set('jobTitle')} error={errors.jobTitle} />
      <TextInput label="Company (optional)" name="company" autoComplete="organization" value={values.company} onChange={set('company')} error={errors.company} />
      <Button type="submit" loading={saving}>
        Save details
      </Button>
    </form>
  );
}
