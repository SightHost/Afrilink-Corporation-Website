// @ts-check
// Stepper (EXPERIENCE.md "Stepper", DESIGN.md "Stepper"): numbered dots joined
// by a line. Done = navy dot with a tick, current = orange dot with a navy
// number, upcoming = outlined. Each state is also in words for screen readers
// ("(completed)", "(current)"), so it is never colour alone.
//
// There is always exactly one <ol> with aria-current="step" in the DOM. The
// compact line ("Step 2 of 4 · Delegates") is a visual summary hidden from
// assistive tech; when it is shown, the list is visually hidden (not removed),
// so screen readers get the same list at every width.
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { Button } from '../primitives/Button.jsx';

/**
 * @typedef {{ id: string, label: string }} Step
 */

/**
 * @param {{
 *   steps: Step[],
 *   currentId: string,
 *   completedIds?: string[],
 *   onStepPress?: (id: string) => void,
 *   variant?: 'horizontal' | 'compact' | 'responsive',
 *   'aria-label'?: string,
 *   className?: string,
 * }} props
 */
export function Stepper({ steps, currentId, completedIds = [], onStepPress, variant = 'responsive', 'aria-label': ariaLabel = 'Checkout progress', className }) {
  const currentIndex = steps.findIndex((s) => s.id === currentId);
  const current = steps[currentIndex];
  const compactText = current ? `Step ${currentIndex + 1} of ${steps.length} · ${current.label}` : '';

  const listClass = {
    horizontal: 'flex',
    compact: 'sr-only',
    responsive: 'sr-only md:not-sr-only md:flex',
  }[variant];
  const compactClass = {
    horizontal: 'hidden',
    compact: 'block',
    responsive: 'block md:hidden',
  }[variant];

  return (
    <div className={className}>
      {variant !== 'horizontal' && (
        <p aria-hidden="true" className={cn('text-label text-text', compactClass)}>
          {compactText}
        </p>
      )}
      <ol aria-label={ariaLabel} className={cn('items-center gap-2', listClass)}>
        {steps.map((step, i) => {
          const isCurrent = step.id === currentId;
          const isDone = !isCurrent && completedIds.includes(step.id);
          const dot = (
            <span
              aria-hidden="true"
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-body-sm font-semibold tabular-nums',
                isDone && 'bg-action-secondary text-on-action-secondary',
                isCurrent && 'bg-action-primary text-on-action-primary',
                !isDone && !isCurrent && 'border border-border-input bg-surface text-text-muted',
              )}
            >
              {isDone ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
          );
          const text = (
            <span className={cn('text-body-sm', isCurrent ? 'text-text font-semibold' : isDone ? 'text-text' : 'text-text-muted')}>
              {/* One text node for assistive tech, so the name reads "Tickets (completed)" */}
              <span aria-hidden="true">{step.label}</span>
              <span className="sr-only">{isDone ? `${step.label} (completed)` : isCurrent ? `${step.label} (current)` : step.label}</span>
            </span>
          );
          return (
            <li key={step.id} aria-current={isCurrent ? 'step' : undefined} className="flex flex-1 items-center gap-2 last:flex-none">
              {isDone && onStepPress ? (
                <Button variant="plain" onPress={() => onStepPress(step.id)} className="flex min-h-control-md items-center gap-2 rounded-full pr-2 data-[hovered]:underline">
                  {dot}
                  {text}
                </Button>
              ) : (
                <span className="flex min-h-control-md items-center gap-2">
                  {dot}
                  {text}
                </span>
              )}
              {i < steps.length - 1 && <span aria-hidden="true" className={cn('h-px min-w-4 flex-1', isDone ? 'bg-action-secondary' : 'bg-border-input')} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
