// @ts-check
// Sign-in wording and checks (EXPERIENCE.md "Voice and tone"), kept apart so
// SignIn.jsx exports only its component (React fast refresh).

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const signInCopy = {
  emailInvalid: 'Enter your email address, like name@example.com.',
  codeInvalid: 'Enter the 6 digits from the email.',
  codeWrong: 'That code is wrong or has expired.',
  captchaFailed: "We couldn't check this request, so no code was sent. Check your connection and try again.",
  captchaFailedVerify: "We couldn't check this request, so your code wasn't used. Check your connection and try again.",
  sendFailed: "We couldn't send a code. Try again in a minute.",
  verifyFailed: "We couldn't check your code. Try again in a minute.",
  rateLimited: 'Too many tries. Wait a minute, then try again.',
  demoOnly: 'This is the demo. Use one of the test accounts below.',
};

/**
 * Supabase Auth's rate-limit errors (HTTP 429, or the over_*_rate_limit codes).
 * @param {{ status?: number, code?: string } | null | undefined} error
 */
export const isRateLimited = (error) => error?.status === 429 || /rate_limit/.test(String(error?.code ?? ''));
