// F0-REQ-17, INV-15: the date controls show and edit in Africa/Johannesburg
// (SAST) with en-ZA segments whatever the device zone. vitest.ui.config.js
// runs these with TZ=UTC; the first test proves it.
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { DateField, DatePicker, DateTimePicker } from '../index.js';
import { calendarDateToIso, isoToCalendarDate, isoToZoned, zonedToIso } from '../lib/dates.js';

afterEach(cleanup);
HTMLCanvasElement.prototype.getContext = () => null;

/** Segment text by type ('day', 'month', 'year', 'hour', 'minute'). */
function segments(group) {
  const out = {};
  for (const el of group.querySelectorAll('[data-type]')) {
    const type = el.getAttribute('data-type');
    if (type !== 'literal') out[type] = el.textContent;
  }
  return out;
}

/** Press ArrowUp on a segment (RAC increments it). */
function increment(el) {
  fireEvent.keyDown(el, { key: 'ArrowUp' });
  fireEvent.keyUp(el, { key: 'ArrowUp' });
}

it('runs on a UTC device', () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toMatch(/^(UTC|Etc\/UTC)$/);
  expect(new Date('2027-03-14T00:00:00Z').getTimezoneOffset()).toBe(0);
});

describe('lib/dates', () => {
  it('round-trips dates and SAST instants', () => {
    expect(calendarDateToIso(isoToCalendarDate('2027-03-14'))).toBe('2027-03-14');
    expect(zonedToIso(isoToZoned('2027-03-14T01:00:00+02:00'))).toBe('2027-03-14T01:00:00+02:00');
    // A UTC instant late on 13 March is 14 March in SAST
    expect(zonedToIso(isoToZoned('2027-03-13T23:00:00Z'))).toBe('2027-03-14T01:00:00+02:00');
    expect(new Date(zonedToIso(isoToZoned('2027-03-14T09:00:00+02:00'))).toISOString()).toBe('2027-03-14T07:00:00.000Z');
  });

  it('takes the SAST date of an instant and only strict YYYY-MM-DD otherwise', () => {
    expect(calendarDateToIso(isoToCalendarDate('2027-03-13T23:00:00Z'))).toBe('2027-03-14');
    expect(calendarDateToIso(isoToCalendarDate('2027-03-14T01:00:00+02:00'))).toBe('2027-03-14');
    expect(calendarDateToIso(isoToCalendarDate('2027-03-13T21:59:00Z'))).toBe('2027-03-13');
    for (const v of ['2027-03-14junk', '2027-03-14 ', '2027-3-14', ' 2027-03-14', '2027-03-14T09:00']) {
      expect(isoToCalendarDate(v), v).toBeNull();
    }
  });

  it('returns null for empty or invalid values', () => {
    for (const v of [null, undefined, '', 'not a date', '2027-13-45']) {
      expect(isoToCalendarDate(v)).toBeNull();
    }
    for (const v of [null, '', 'garbage', '2027-03-14']) {
      expect(isoToZoned(v)).toBeNull();
    }
    expect(zonedToIso(null)).toBeNull();
    expect(calendarDateToIso(null)).toBeNull();
  });
});

describe('DatePicker on a UTC device', () => {
  it('shows en-ZA segments and "SAST"; editing the day emits YYYY-MM-DD', () => {
    const onChange = vi.fn();
    function Harness() {
      const [v, setV] = useState('2027-03-14');
      return (
        <DatePicker
          label="Archive date"
          value={v}
          onChange={(next) => {
            onChange(next);
            setV(next);
          }}
        />
      );
    }
    render(<Harness />);
    const group = screen.getByRole('group', { name: /Archive date/ });
    expect(segments(group)).toEqual({ year: '2027', month: '03', day: '14' });
    // en-ZA order: year/month/day
    expect(group.textContent).toMatch(/2027\/03\/14/);
    expect(screen.getByText('SAST')).toBeTruthy();

    increment(within(group).getByRole('spinbutton', { name: /day/ }));
    expect(onChange).toHaveBeenLastCalledWith('2027-03-15');
    expect(segments(group).day).toBe('15');
  });

  it('an invalid value shows an empty field', () => {
    render(<DatePicker label="Refund deadline" value="garbage" />);
    const group = screen.getByRole('group', { name: /Refund deadline/ });
    for (const el of group.querySelectorAll('[role="spinbutton"]')) {
      expect(el.getAttribute('aria-valuenow')).toBeNull();
    }
  });
});

describe('today and the placeholder come from SAST, not the device zone', () => {
  // 23:30 UTC on 13 March is 01:30 SAST on 14 March
  afterEach(() => vi.useRealTimers());

  it('an empty DateField starts editing from the SAST date', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-13T23:30:00Z'));
    render(<DateField label="From" value={null} />);
    const group = screen.getByRole('group', { name: /From/ });
    const day = within(group).getByRole('spinbutton', { name: /day/ });
    increment(day);
    expect(day.getAttribute('aria-valuenow')).toBe('14');
    const month = within(group).getByRole('spinbutton', { name: /month/ });
    increment(month);
    expect(month.getAttribute('aria-valuenow')).toBe('3');
  });

  it('the calendar rings 14 March as today', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-13T23:30:00Z'));
    render(<DatePicker label="Archive date" value={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Open calendar/ }));
    const ringed = [...document.querySelectorAll('[role="gridcell"] > *')].filter((el) => el.className.split(' ').includes('border-focus-ring'));
    expect(ringed.map((el) => el.textContent)).toEqual(['14']);
    expect(screen.getByRole('heading', { name: /March 2027/ })).toBeTruthy();
  });
});

describe('DateTimePicker across midnight UTC', () => {
  it('shows 14 March 01:00 SAST for 2027-03-14T01:00:00+02:00 (not 13 March 23:00)', () => {
    render(<DateTimePicker label="Event starts" value="2027-03-14T01:00:00+02:00" />);
    const group = screen.getByRole('group', { name: /Event starts/ });
    const s = segments(group);
    expect(s).toMatchObject({ year: '2027', month: '03', day: '14', minute: '00' });
    expect(s.hour.padStart(2, '0')).toBe('01');
    expect(s.dayPeriod).toBeUndefined(); // 24-hour cycle
    expect(screen.getByText('SAST')).toBeTruthy();
  });

  it('a UTC (Z) value is shown in SAST', () => {
    render(<DateTimePicker label="Send time" value="2027-03-13T23:00:00Z" />);
    const s = segments(screen.getByRole('group', { name: /Send time/ }));
    expect(s).toMatchObject({ day: '14', month: '03' });
    expect(s.hour.padStart(2, '0')).toBe('01');
  });

  it('editing emits ISO with +02:00', () => {
    const onChange = vi.fn();
    render(<DateTimePicker label="Event starts" value="2027-03-14T01:00:00+02:00" onChange={onChange} />);
    const group = screen.getByRole('group', { name: /Event starts/ });
    increment(within(group).getByRole('spinbutton', { name: /hour/ }));
    expect(onChange).toHaveBeenLastCalledWith('2027-03-14T02:00:00+02:00');
  });

  it('clearing every segment emits null; a null value is an empty field', () => {
    const onChange = vi.fn();
    function Harness() {
      const [v, setV] = useState('2027-03-14T01:00:00+02:00');
      return (
        <DateTimePicker
          label="Event ends"
          value={v}
          onChange={(next) => {
            onChange(next);
            setV(next);
          }}
        />
      );
    }
    render(<Harness />);
    const group = screen.getByRole('group', { name: /Event ends/ });
    for (const el of within(group).getAllByRole('spinbutton')) {
      for (let i = 0; i < 4; i++) {
        fireEvent.keyDown(el, { key: 'Backspace' });
        fireEvent.keyUp(el, { key: 'Backspace' });
      }
    }
    expect(onChange).toHaveBeenLastCalledWith(null);
    for (const el of within(group).getAllByRole('spinbutton')) {
      expect(el.getAttribute('aria-valuenow')).toBeNull();
    }
  });
});

describe('DateField', () => {
  it('edits a typed date in en-ZA and emits YYYY-MM-DD', () => {
    const onChange = vi.fn();
    render(<DateField label="From" value="2027-01-30" onChange={onChange} />);
    const group = screen.getByRole('group', { name: /From/ });
    expect(segments(group)).toEqual({ year: '2027', month: '01', day: '30' });
    increment(within(group).getByRole('spinbutton', { name: /day/ }));
    expect(onChange).toHaveBeenLastCalledWith('2027-01-31');
  });

  it('min and max mark an out-of-range value invalid', () => {
    // validationBehavior="aria" shows the range error live instead of on submit
    render(<DateField label="To" value="2027-05-01" minValue="2027-01-01" maxValue="2027-04-30" validationBehavior="aria" />);
    const group = screen.getByRole('group', { name: /To/ });
    expect(group.closest('[data-invalid]')).not.toBeNull();
    cleanup();
    render(<DateField label="To" value="2027-04-30" minValue="2027-01-01" maxValue="2027-04-30" validationBehavior="aria" />);
    expect(screen.getByRole('group', { name: /To/ }).closest('[data-invalid]')).toBeNull();
  });
});

it('date controls have no axe violations', async () => {
  const { container } = render(
    <div>
      <DateField label="From" value="2027-01-31" hint="Inclusive" />
      <DatePicker label="Archive date" value="2027-03-14" />
      <DateTimePicker label="Event starts" value="2027-03-14T09:00:00+02:00" error="Sales must close before the event starts." />
    </div>,
  );
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
});
