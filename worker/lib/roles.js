// @ts-check
// Role names and screen access (AD-6). The database is the enforcement layer
// (has_role() in RLS policies and functions, INV-7); roleAccess() only picks
// which screens and links to show, and mirrors has_role's implications:
// admin passes event_team, event_team (and so admin) passes checkin_staff for
// any event, finance stands alone.

/** Every role in user_roles.role, in the same order as the check constraint. */
export const ROLES = /** @type {const} */ (['delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin']);

/** Roles that open the organiser console (/admin, /api/admin/*). */
export const STAFF_ROLES = /** @type {const} */ (['event_team', 'finance', 'admin']);

/**
 * @typedef {object} RoleAccess
 * @property {boolean} console event_team, finance or admin
 * @property {boolean} checkin checkin_staff for some event, or event_team / admin
 * @property {boolean} admin admin
 */

/**
 * @param {Array<{ role: string }> | null | undefined} rows the caller's own user_roles rows
 * @returns {RoleAccess}
 */
export function roleAccess(rows) {
  const names = new Set((rows ?? []).map((r) => r.role));
  return {
    console: STAFF_ROLES.some((r) => names.has(r)),
    checkin: names.has('checkin_staff') || names.has('event_team') || names.has('admin'),
    admin: names.has('admin'),
  };
}
