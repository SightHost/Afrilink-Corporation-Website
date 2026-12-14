// @ts-check
// NumberField for quantities (EXPERIENCE.md "FormField and inputs"): RAC
// NumberField with a visible label, a 16px input and 44px "Fewer" / "More"
// buttons. Whole numbers only; the value is clamped to min..max by React Aria
// on blur and on every button press.
import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button as RACButton, Group, Input as RACInput, NumberField as RACNumberField } from 'react-aria-components';
import { cn } from '../lib/cn.js';
import { FieldParts } from './Field.jsx';

const stepButton =
  'flex h-11 w-11 min-h-control-md shrink-0 items-center justify-center rounded-full text-text cursor-pointer outline-none transition-colors ' +
  'data-[hovered]:bg-surface-muted data-[disabled]:cursor-not-allowed data-[disabled]:text-disabled-fg ' +
  'data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring';

/**
 * @param {{
 *   value: number,
 *   onChange: (n: number) => void,
 *   min: number,
 *   max: number,
 *   step?: number,
 *   label: React.ReactNode,
 *   hint?: React.ReactNode,
 *   error?: string,
 *   className?: string,
 * } & Record<string, any>} props
 */
export function NumberField({ value, onChange, min, max, step = 1, label, hint, error, className, ...rest }) {
  return (
    <RACNumberField
      className={className}
      value={value}
      onChange={(n) => onChange(Number.isFinite(n) ? n : min)}
      minValue={min}
      maxValue={max}
      step={step}
      formatOptions={{ maximumFractionDigits: 0 }}
      isInvalid={error ? true : undefined}
      {...rest}
    >
      <FieldParts label={label} hint={hint} error={error}>
        <Group
          className={cn(
            'inline-flex items-center gap-1 rounded-form border border-border-input bg-surface p-0.5',
            'data-[focus-within]:outline data-[focus-within]:outline-2 data-[focus-within]:outline-offset-2 data-[focus-within]:outline-focus-ring',
            'data-[invalid]:border-2 data-[invalid]:border-status-danger-fg data-[disabled]:bg-disabled-bg',
          )}
        >
          <RACButton slot="decrement" aria-label="Fewer" className={stepButton}>
            <Minus aria-hidden="true" className="h-4 w-4" />
          </RACButton>
          <RACInput className="w-14 min-h-control-md bg-transparent text-center text-body-app text-text tabular-nums outline-none data-[disabled]:text-disabled-fg" />
          <RACButton slot="increment" aria-label="More" className={stepButton}>
            <Plus aria-hidden="true" className="h-4 w-4" />
          </RACButton>
        </Group>
      </FieldParts>
    </RACNumberField>
  );
}
