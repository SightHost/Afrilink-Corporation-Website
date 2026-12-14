// @ts-check
// Helpers for the console job status panel (OpsStatus.jsx), kept apart so
// that file exports only its component (React fast refresh).
import { SAST, SAST_LABEL } from '../../ui/index.js';

export const OPS_STATUS_PATH = '/api/admin/ops-status';

/**
 * "14 Mar 2027, 09:00 SAST"
 * @param {string | null | undefined} iso
 */
export function formatSast(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const text = new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: SAST,
  }).format(date);
  return `${text} ${SAST_LABEL}`;
}
