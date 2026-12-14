// @ts-check
// Map a Postgres function error (raise exception '<CODE>', AD-8) to the API
// error envelope (AD-23). FORBIDDEN → 403; the other known codes → 400 with a
// user-facing message; anything else is rethrown and becomes INTERNAL.

import { ApiError } from '../middleware/errors.js';

export const FORBIDDEN_MESSAGE = 'You do not have access to this.';

/** Known function error codes and their user-facing text (E01 roles and delegates migrations). */
export const DB_ERROR_MESSAGES = {
  INVALID_ROLE: 'That role does not exist.',
  EVENT_REQUIRED: 'Choose the event this check-in role is for.',
  EVENT_NOT_ALLOWED: 'Only the check-in role is given for one event.',
  EVENT_NOT_FOUND: 'That event does not exist.',
  USER_NOT_FOUND: 'No account has that email address yet. Ask them to sign in once first.',
  LAST_ADMIN: 'This is the last admin. Make someone else an admin first.',
  // E01 delegates migration (update_my_details, record_portal_action)
  INVALID_DETAILS: 'Check your details: first and last name are required (up to 100 characters), the phone number may hold only digits, spaces and + ( ) -, and job title and company are up to 120 characters.',
  INVALID_ACTION: 'That action is not recorded.',
};

/**
 * @param {unknown} error a supabase-js (PostgREST) error
 * @returns {never}
 */
export function throwDbError(error) {
  const code = String(/** @type {{ message?: unknown }} */ (error)?.message ?? '');
  if (code === 'FORBIDDEN') throw new ApiError(403, 'FORBIDDEN', FORBIDDEN_MESSAGE);
  if (Object.hasOwn(DB_ERROR_MESSAGES, code)) {
    throw new ApiError(400, code, DB_ERROR_MESSAGES[/** @type {keyof typeof DB_ERROR_MESSAGES} */ (code)]);
  }
  throw error;
}
