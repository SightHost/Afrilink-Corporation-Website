// @ts-check
// Date helpers for src/ui (INV-15): every date control shows and edits in
// Africa/Johannesburg (SAST, UTC+2, no daylight saving) whatever the device
// zone. Values cross the component boundary as ISO strings:
//   date       'YYYY-MM-DD'
//   date-time  'YYYY-MM-DDTHH:mm:ss+02:00' (convertible to UTC by any parser)
import { parseAbsolute, parseDate, toCalendarDate, toZoned } from '@internationalized/date';

export const SAST = 'Africa/Johannesburg';
export const SAST_LABEL = 'SAST';
export const LOCALE = 'en-ZA';

/**
 * 'YYYY-MM-DD' → CalendarDate. An ISO instant with a time part ('…T…+02:00'
 * or '…Z') becomes its SAST date, so 2027-03-13T23:00:00Z is 14 March.
 * Anything else (empty, malformed, trailing junk) → null.
 * @param {string | null | undefined} value
 * @returns {import('@internationalized/date').CalendarDate | null}
 */
export function isoToCalendarDate(value) {
  if (!value || typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    try {
      return parseDate(value);
    } catch {
      return null;
    }
  }
  const zoned = isoToZoned(value);
  return zoned ? toCalendarDate(zoned) : null;
}

/**
 * CalendarDate (or any date value) → 'YYYY-MM-DD', or null.
 * @param {{ year: number, month: number, day: number } | null | undefined} date
 * @returns {string | null}
 */
export function calendarDateToIso(date) {
  if (!date) return null;
  const pad = (/** @type {number} */ n, w = 2) => String(n).padStart(w, '0');
  return `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`;
}

/**
 * ISO instant with an offset or `Z` → ZonedDateTime in SAST, or null.
 * @param {string | null | undefined} value
 * @returns {import('@internationalized/date').ZonedDateTime | null}
 */
export function isoToZoned(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    return parseAbsolute(value, SAST);
  } catch {
    return null;
  }
}

/**
 * ZonedDateTime → ISO with the SAST offset, e.g. '2027-03-14T09:00:00+02:00'.
 * A value in another zone is converted to SAST first.
 * @param {import('@internationalized/date').ZonedDateTime | null | undefined} zdt
 * @returns {string | null}
 */
export function zonedToIso(zdt) {
  if (!zdt) return null;
  const z = zdt.timeZone === SAST ? zdt : toZoned(zdt, SAST);
  const pad = (/** @type {number} */ n, w = 2) => String(n).padStart(w, '0');
  const offsetMin = Math.round(z.offset / 60000);
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  return `${calendarDateToIso(z)}T${pad(z.hour)}:${pad(z.minute)}:${pad(z.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/**
 * Event date for passes and cards, always in SAST: "Sunday, 14 March 2027".
 * @param {string} iso any ISO instant
 */
export function formatSastDate(iso) {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'full', timeZone: SAST }).format(new Date(iso));
}

/**
 * 24-hour SAST time without the label: "09:00". Callers add SAST_LABEL.
 * @param {string} iso any ISO instant
 */
export function formatSastTime(iso) {
  return new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: SAST }).format(new Date(iso));
}

/**
 * Date and time with the zone label, for deadlines: "31 Jan 2027, 23:59 SAST".
 * Built from parts so the output does not depend on the ICU version's literals.
 * @param {string} iso any ISO instant
 */
export function formatSastDateTime(iso) {
  const parts = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: SAST,
  }).formatToParts(new Date(iso));
  /** @param {string} type */
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} ${SAST_LABEL}`;
}
