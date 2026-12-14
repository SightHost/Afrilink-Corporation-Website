// @ts-check
// HoldTimer (EXPERIENCE.md "Domain components", DESIGN.md "Hold timer"): a
// neutral badge with a clock and "Seats held for mm:ss", warning tone in the
// last 5 minutes. The ticking text is not a live region; a separate polite
// status speaks twice only: when 5 minutes are left and when the hold ends
// (EXPERIENCE.md "Accessibility floor").
import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '../primitives/Badge.jsx';

const WARN_SECONDS = 5 * 60;
export const HOLD_WARNING_TEXT = '5 minutes left to finish your booking.';
export const HOLD_EXPIRED_TEXT = 'Your seats were released.';

/** @param {number} totalSeconds */
function mmss(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * @param {string} expiresAt
 * @param {number} nowMs
 */
function secondsLeft(expiresAt, nowMs) {
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - nowMs) / 1000));
}

/**
 * @param {{ expiresAt: string, onExpire?: () => void, now?: () => number, className?: string }} props
 */
export function HoldTimer({ expiresAt, onExpire, now = Date.now, className }) {
  const [nowMs, setNowMs] = useState(() => now());
  const [announcement, setAnnouncement] = useState('');
  const remaining = secondsLeft(expiresAt, nowMs);
  // Mounting with 5 minutes or less left is not a "crossing": no warning then.
  const warnedRef = useRef(remaining <= WARN_SECONDS);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  const nowRef = useRef(now);
  useEffect(() => {
    onExpireRef.current = onExpire;
    nowRef.current = now;
  });

  const isExpired = remaining === 0;
  useEffect(() => {
    if (isExpired) return undefined;
    const id = setInterval(() => setNowMs(nowRef.current()), 1000);
    return () => clearInterval(id);
  }, [isExpired, expiresAt]);

  useEffect(() => {
    if (remaining === 0) {
      if (!expiredRef.current) {
        expiredRef.current = true;
        setAnnouncement(HOLD_EXPIRED_TEXT);
        onExpireRef.current?.();
      }
      return;
    }
    if (remaining <= WARN_SECONDS && !warnedRef.current) {
      warnedRef.current = true;
      setAnnouncement(HOLD_WARNING_TEXT);
    }
  }, [remaining]);

  return (
    <span className={className}>
      <Badge tone={remaining <= WARN_SECONDS ? 'warning' : 'neutral'} className="tabular-nums">
        <Clock aria-hidden="true" className="h-3.5 w-3.5" />
        Seats held for {mmss(remaining)}
      </Badge>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </span>
  );
}
