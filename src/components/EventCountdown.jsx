import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatEventDate, formatEventTime } from '../lib/eventsApi';
import { Button } from '../ui/index.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function remaining(target, now) {
  const ms = Math.max(0, target - now);
  return {
    done: ms === 0,
    parts: [
      { value: Math.floor(ms / DAY), label: 'Days' },
      { value: Math.floor((ms % DAY) / HOUR), label: 'Hrs' },
      { value: Math.floor((ms % HOUR) / MINUTE), label: 'Min' },
      { value: Math.floor((ms % MINUTE) / SECOND), label: 'Sec' },
    ],
  };
}

const pad = (n) => String(n).padStart(2, '0');

// A live countdown to one event's start, ticking every second.
// The numbers are hidden from screen readers (they would be read out every second);
// the button's label gives the event and its date instead.
export default function EventCountdown({ event, onOpen, className = '' }) {
  const target = new Date(event.starts_at).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (now >= target) return undefined;
    const id = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(id);
  }, [target, now >= target]); // eslint-disable-line react-hooks/exhaustive-deps

  const { done, parts } = remaining(target, now);
  const when = `${formatEventDate(event.starts_at)} at ${formatEventTime(event.starts_at)}`;

  return (
    <Button
      variant="plain"
      type="button"
      onPress={onOpen}
      aria-label={`Next event: ${event.title}, ${when}. View event`}
      className={`group text-left rounded-xl border border-white/15 bg-white/[0.04] hover:border-afrilink-orange/60 hover:bg-white/[0.07] transition-colors px-4 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-afrilink-gold ${className}`}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold text-afrilink-gold">
        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{done ? 'Starting now' : 'Next event starts in'}</span>
      </div>
      <div className="mt-1 text-sm font-semibold text-white truncate max-w-[320px] group-hover:text-afrilink-gold transition-colors">
        {event.title}
      </div>
      {!done && (
        <div className="mt-2 flex items-start gap-2" aria-hidden="true">
          {parts.map((p, i) => (
            <React.Fragment key={p.label}>
              {i > 0 && <span className="text-white/40 font-heading text-2xl leading-none py-1">:</span>}
              <div className="flex flex-col items-center">
                <span className="min-w-[2.75rem] rounded-md bg-white/10 px-2 py-1 text-center font-heading text-2xl font-semibold leading-none text-white tabular-nums">
                  {i === 0 ? p.value : pad(p.value)}
                </span>
                <span className="mt-1 text-[11px] font-semibold text-white/60">{p.label}</span>
              </div>
            </React.Fragment>
          ))}
        </div>
      )}
    </Button>
  );
}
