// @ts-check
// Date and date-time controls (INV-15, EXPERIENCE.md "Date and time
// components"). They show and edit in Africa/Johannesburg with en-ZA
// segments, whatever the device zone, and say "SAST" in the label area.
// Values in and out are ISO strings:
//   DateField, DatePicker  'YYYY-MM-DD'
//   DateTimePicker         '2027-03-14T09:00:00+02:00'
// An empty or unparseable value shows an empty field; clearing emits null.
import React, { useMemo } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Button as RACButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  DateField as RACDateField,
  DateInput,
  DatePicker as RACDatePicker,
  DateSegment,
  Dialog as RACDialog,
  Group,
  Heading,
  I18nProvider,
  Popover,
} from 'react-aria-components';
import { isSameDay, now, today } from '@internationalized/date';
import { cn } from '../lib/cn.js';
import { calendarDateToIso, isoToCalendarDate, isoToZoned, LOCALE, SAST, SAST_LABEL, zonedToIso } from '../lib/dates.js';
import { FieldParts, inputClass } from '../primitives/Field.jsx';

const sastSuffix = <span className="ml-1.5 font-medium text-text-muted">{SAST_LABEL}</span>;

const segmentClass =
  'rounded-sm px-0.5 tabular-nums outline-none caret-transparent data-[placeholder]:text-text-muted data-[type=literal]:px-0 data-[focused]:bg-action-secondary data-[focused]:text-on-action-secondary';

function Segments() {
  return <DateInput className="flex flex-1 items-center">{(segment) => <DateSegment segment={segment} className={segmentClass} />}</DateInput>;
}

const navButton =
  'flex h-11 w-11 items-center justify-center rounded-full text-text outline-none data-[hovered]:bg-surface-muted data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-focus-ring';

function CalendarPopover() {
  return (
    <Popover className="rounded-md border border-border-subtle bg-surface p-3 shadow-card-hover">
      <RACDialog className="outline-none">
        <Calendar>
          <header className="mb-2 flex items-center justify-between gap-2">
            <RACButton slot="previous" className={navButton} aria-label="Previous month">
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </RACButton>
            <Heading className="text-title-sm text-text" />
            <RACButton slot="next" className={navButton} aria-label="Next month">
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </RACButton>
          </header>
          <CalendarGrid className="border-separate border-spacing-0.5">
            {(date) => (
              <CalendarCell
                date={date}
                className={cn(
                  'flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-body-sm text-text outline-none',
                  'data-[hovered]:bg-surface-muted data-[outside-month]:hidden',
                  // "Today" is today in SAST, not in the device zone (RAC's data-today)
                  isSameDay(date, today(SAST)) && 'border border-focus-ring',
                  'data-[selected]:bg-action-primary data-[selected]:text-on-action-primary',
                  'data-[unavailable]:text-disabled-fg data-[unavailable]:line-through data-[disabled]:text-disabled-fg',
                  'data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring',
                )}
              />
            )}
          </CalendarGrid>
        </Calendar>
      </RACDialog>
    </Popover>
  );
}

/**
 * @typedef {object} DateProps
 * @property {string | null | undefined} value
 * @property {(value: string | null) => void} [onChange]
 * @property {React.ReactNode} label
 * @property {React.ReactNode} [hint]
 * @property {string} [error]
 * @property {boolean} [isRequired]
 * @property {boolean} [isDisabled]
 * @property {string} [minValue] same format as value
 * @property {string} [maxValue] same format as value
 * @property {(date: string) => boolean} [isDateUnavailable] receives 'YYYY-MM-DD'
 * @property {string} [name]
 * @property {string} [className]
 */

/**
 * Typed date with no popover (dense filters). Value 'YYYY-MM-DD'.
 * @param {DateProps} props
 */
export function DateField({ value, onChange, label, hint, error, minValue, maxValue, isDateUnavailable, className, ...rest }) {
  return (
    <I18nProvider locale={LOCALE}>
      <RACDateField
        className={className}
        value={isoToCalendarDate(value)}
        onChange={(d) => onChange?.(calendarDateToIso(d))}
        placeholderValue={today(SAST)}
        minValue={isoToCalendarDate(minValue) ?? undefined}
        maxValue={isoToCalendarDate(maxValue) ?? undefined}
        isDateUnavailable={isDateUnavailable ? (d) => isDateUnavailable(/** @type {string} */ (calendarDateToIso(d))) : undefined}
        isInvalid={error ? true : undefined}
        {...rest}
      >
        <FieldParts label={label} hint={hint} error={error} labelSuffix={sastSuffix}>
          <DateInput className={cn(inputClass, 'flex items-center')}>{(segment) => <DateSegment segment={segment} className={segmentClass} />}</DateInput>
        </FieldParts>
      </RACDateField>
    </I18nProvider>
  );
}

/**
 * Date with a calendar popover. Value 'YYYY-MM-DD'.
 * @param {DateProps} props
 */
export function DatePicker({ value, onChange, label, hint, error, minValue, maxValue, isDateUnavailable, className, ...rest }) {
  return (
    <I18nProvider locale={LOCALE}>
      <RACDatePicker
        className={className}
        value={isoToCalendarDate(value)}
        onChange={(d) => onChange?.(calendarDateToIso(d))}
        placeholderValue={today(SAST)}
        minValue={isoToCalendarDate(minValue) ?? undefined}
        maxValue={isoToCalendarDate(maxValue) ?? undefined}
        isDateUnavailable={isDateUnavailable ? (d) => isDateUnavailable(/** @type {string} */ (calendarDateToIso(d))) : undefined}
        isInvalid={error ? true : undefined}
        {...rest}
      >
        <FieldParts label={label} hint={hint} error={error} labelSuffix={sastSuffix}>
          <Group className={cn(inputClass, 'flex items-center gap-2 pr-1')}>
            <Segments />
            <RACButton className={navButton} aria-label="Open calendar">
              <CalendarDays aria-hidden="true" className="h-4 w-4" />
            </RACButton>
          </Group>
        </FieldParts>
        <CalendarPopover />
      </RACDatePicker>
    </I18nProvider>
  );
}

/**
 * Date and time in SAST, to the minute, 24-hour. Value is ISO with offset,
 * e.g. '2027-03-14T09:00:00+02:00'; any ISO instant (also `Z`) is accepted and
 * shown in SAST.
 * @param {DateProps & { granularity?: 'minute' | 'hour' }} props
 */
export function DateTimePicker({ value, onChange, label, hint, error, minValue, maxValue, isDateUnavailable, granularity = 'minute', className, ...rest }) {
  const placeholder = useMemo(() => now(SAST).set({ hour: 9, minute: 0, second: 0, millisecond: 0 }), []);
  return (
    <I18nProvider locale={LOCALE}>
      <RACDatePicker
        className={className}
        value={isoToZoned(value)}
        onChange={(d) => onChange?.(zonedToIso(/** @type {any} */ (d)))}
        placeholderValue={placeholder}
        granularity={granularity}
        hourCycle={24}
        hideTimeZone
        minValue={isoToZoned(minValue) ?? undefined}
        maxValue={isoToZoned(maxValue) ?? undefined}
        isDateUnavailable={isDateUnavailable ? (d) => isDateUnavailable(/** @type {string} */ (calendarDateToIso(d))) : undefined}
        isInvalid={error ? true : undefined}
        {...rest}
      >
        <FieldParts label={label} hint={hint} error={error} labelSuffix={sastSuffix}>
          <Group className={cn(inputClass, 'flex items-center gap-2 pr-1')}>
            <Segments />
            <RACButton className={navButton} aria-label="Open calendar">
              <CalendarDays aria-hidden="true" className="h-4 w-4" />
            </RACButton>
          </Group>
        </FieldParts>
        <CalendarPopover />
      </RACDatePicker>
    </I18nProvider>
  );
}
