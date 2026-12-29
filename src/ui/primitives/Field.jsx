// @ts-check
// Form field family (DESIGN.md "Input family", EXPERIENCE.md "FormField and
// inputs"). Every control is a React Aria Components field: the visible label
// is its accessible name, hint and error are joined by aria-describedby, and
// an error sets aria-invalid. Inputs are at least 44px tall with 16px text,
// a `border-input` outline (3.31:1) and a navy focus ring.
import React from 'react';
import { ChevronDown, Check } from 'lucide-react';
import {
  Checkbox as RACCheckbox,
  FieldError,
  Input as RACInput,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Radio as RACRadio,
  RadioGroup as RACRadioGroup,
  Select as RACSelect,
  SelectValue,
  Button as RACButton,
  Text,
  TextArea as RACTextArea,
  TextField,
} from 'react-aria-components';
import { cn } from '../lib/cn.js';

export const labelClass = 'block text-label text-text-secondary mb-1.5';
export const hintClass = 'block text-body-sm text-text-muted mt-1.5';
export const errorClass = 'block text-body-sm text-status-danger-fg mt-1.5';

/** The `input` look: shared by text inputs, selects, textareas and date fields. */
export const inputClass =
  'w-full min-h-control-md rounded-form border border-border-input bg-surface px-4 py-2 text-body-app text-text placeholder:text-text-muted outline-none transition-colors ' +
  'data-[focused]:outline data-[focused]:outline-2 data-[focused]:outline-offset-2 data-[focused]:outline-focus-ring ' +
  'data-[focus-within]:outline data-[focus-within]:outline-2 data-[focus-within]:outline-offset-2 data-[focus-within]:outline-focus-ring ' +
  'data-[invalid]:border-2 data-[invalid]:border-status-danger-fg data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-fg';

/**
 * Label, hint and error around a control. Used by every field below; export
 * for custom controls that are themselves RAC fields.
 * @param {{ label?: React.ReactNode, hint?: React.ReactNode, error?: React.ReactNode, labelClassName?: string, children?: React.ReactNode, labelSuffix?: React.ReactNode }} props
 */
export function FieldParts({ label, hint, error, labelClassName, labelSuffix, children }) {
  return (
    <>
      {label != null && (
        <Label className={cn(labelClass, labelClassName)}>
          {label}
          {labelSuffix}
        </Label>
      )}
      {children}
      {hint != null && (
        <Text slot="description" className={hintClass}>
          {hint}
        </Text>
      )}
      <FieldError className={errorClass}>{error}</FieldError>
    </>
  );
}

/**
 * A label, hint and error wrapper for a control that is not a RAC field
 * (rare; prefer the fields below). `htmlFor` names the control's id.
 * @param {{ label: React.ReactNode, htmlFor?: string, hint?: React.ReactNode, error?: React.ReactNode, className?: string, labelClassName?: string, children?: React.ReactNode }} props
 */
export function FormField({ label, htmlFor, hint, error, className, labelClassName, children }) {
  return (
    <div className={className}>
      {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label htmlFor={htmlFor} className={cn(labelClass, labelClassName)}>
        {label}
      </label>
      {children}
      {hint != null && <span className={hintClass}>{hint}</span>}
      {error != null && error !== '' && (
        <span role="alert" className={errorClass}>
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * @typedef {object} TextInputOwnProps
 * @property {React.ReactNode} [label] visible label; without one pass aria-label
 * @property {React.ReactNode} [hint]
 * @property {string} [error] shows the error and sets aria-invalid
 * @property {string} [placeholder]
 * @property {'default' | 'plain'} [variant] 'plain' drops the input look (marketing migration only)
 * @property {string} [className] wrapper classes
 * @property {string} [inputClassName] classes merged onto the <input>
 * @property {string} [labelClassName]
 * @property {React.Ref<HTMLInputElement>} [inputRef]
 */

/**
 * Text, email, tel, search or password input. `onChange` receives the string.
 * @param {TextInputOwnProps & import('react-aria-components').TextFieldProps & Record<string, any>} props
 */
export function TextInput({ label, hint, error, placeholder, variant = 'default', className, inputClassName, labelClassName, inputRef, ...rest }) {
  return (
    <TextField className={className} isInvalid={error ? true : undefined} {...rest}>
      <FieldParts label={label} hint={hint} error={error} labelClassName={labelClassName}>
        <RACInput ref={inputRef} placeholder={placeholder} className={variant === 'plain' ? cn('outline-none data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring', inputClassName) : cn(inputClass, inputClassName)} />
      </FieldParts>
    </TextField>
  );
}

/**
 * Multi-line text. `onChange` receives the string.
 * @param {TextInputOwnProps & { rows?: number } & import('react-aria-components').TextFieldProps & Record<string, any>} props
 */
export function Textarea({ label, hint, error, placeholder, rows = 4, className, inputClassName, labelClassName, inputRef, variant: _v, ...rest }) {
  return (
    <TextField className={className} isInvalid={error ? true : undefined} {...rest}>
      <FieldParts label={label} hint={hint} error={error} labelClassName={labelClassName}>
        <RACTextArea ref={inputRef} rows={rows} placeholder={placeholder} className={cn(inputClass, 'py-3', inputClassName)} />
      </FieldParts>
    </TextField>
  );
}

/**
 * @typedef {{ value: string, label: string, isDisabled?: boolean }} SelectOption
 */

/**
 * Single select on RAC Select (button + listbox popover; a hidden native
 * select keeps form submission and autofill working).
 * @param {{
 *   label?: React.ReactNode, hint?: React.ReactNode, error?: string,
 *   options: SelectOption[], value?: string | null, onChange?: (value: string | null) => void,
 *   placeholder?: string, name?: string, isRequired?: boolean, isDisabled?: boolean,
 *   className?: string, triggerClassName?: string, labelClassName?: string,
 * } & Record<string, any>} props
 */
export function Select({ label, hint, error, options, value, onChange, placeholder = 'Select an option', className, triggerClassName, labelClassName, ...rest }) {
  return (
    <RACSelect
      className={cn('group', className)}
      selectedKey={value === '' || value == null ? null : value}
      onSelectionChange={(key) => onChange?.(key == null ? null : String(key))}
      placeholder={placeholder}
      isInvalid={error ? true : undefined}
      {...rest}
    >
      <FieldParts label={label} hint={hint} error={error} labelClassName={labelClassName}>
        <RACButton className={cn(inputClass, 'group-data-[invalid]:border-2 group-data-[invalid]:border-status-danger-fg flex items-center justify-between gap-2 text-left cursor-pointer data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring', triggerClassName)}>
          <SelectValue className="truncate data-[placeholder]:text-text-muted" />
          <ChevronDown aria-hidden="true" className="w-4 h-4 shrink-0 text-text-muted" />
        </RACButton>
      </FieldParts>
      <Popover className="min-w-[--trigger-width] max-h-72 overflow-auto rounded-md border border-border-subtle bg-surface shadow-card-hover">
        <ListBox className="p-1 outline-none" items={options}>
          {(o) => (
            <ListBoxItem
              id={o.value}
              textValue={o.label}
              isDisabled={o.isDisabled}
              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-sm px-3 py-2 text-body-app text-text outline-none data-[focused]:bg-afrilink-orange-tint data-[selected]:font-semibold data-[disabled]:text-disabled-fg"
            >
              {({ isSelected }) => (
                <>
                  <span>{o.label}</span>
                  {isSelected && <Check aria-hidden="true" className="w-4 h-4" />}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </RACSelect>
  );
}

const boxClass =
  'flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-border-input bg-surface text-on-action-secondary transition-colors ' +
  'group-data-[selected]:bg-action-secondary group-data-[selected]:border-action-secondary ' +
  'group-data-[focus-visible]:outline group-data-[focus-visible]:outline-2 group-data-[focus-visible]:outline-offset-2 group-data-[focus-visible]:outline-focus-ring ' +
  'group-data-[invalid]:border-status-danger-fg';

/**
 * Checkbox with its label as children. The whole row is the hit area.
 * `onChange` receives the boolean.
 * @param {{ className?: string, boxClassName?: string, children?: React.ReactNode } & import('react-aria-components').CheckboxProps & Record<string, any>} props
 */
export function Checkbox({ className, boxClassName, children, ...rest }) {
  return (
    <RACCheckbox className={cn('group flex items-start gap-2.5 min-h-control-md cursor-pointer data-[disabled]:cursor-not-allowed', className)} {...rest}>
      {({ isSelected }) => (
        <>
          <span aria-hidden="true" className={cn(boxClass, 'mt-0.5', boxClassName)}>
            {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
          </span>
          <span className="min-w-0">{children}</span>
        </>
      )}
    </RACCheckbox>
  );
}

/**
 * Radio group. `onChange` receives the selected value string.
 * @param {{ label?: React.ReactNode, hint?: React.ReactNode, error?: string, className?: string, labelClassName?: string, children?: React.ReactNode } & import('react-aria-components').RadioGroupProps & Record<string, any>} props
 */
export function RadioGroup({ label, hint, error, className, labelClassName, children, ...rest }) {
  return (
    <RACRadioGroup className={className} isInvalid={error ? true : undefined} {...rest}>
      <FieldParts label={label} hint={hint} error={error} labelClassName={labelClassName}>
        {children}
      </FieldParts>
    </RACRadioGroup>
  );
}

const dotClass =
  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border-input bg-surface transition-colors ' +
  'group-data-[selected]:border-action-secondary group-data-[selected]:bg-action-secondary ' +
  'group-data-[focus-visible]:outline group-data-[focus-visible]:outline-2 group-data-[focus-visible]:outline-offset-2 group-data-[focus-visible]:outline-focus-ring';

/**
 * One radio in a RadioGroup. `children` is the label (or a render function
 * receiving `{ isSelected, isDisabled }` for card-style options). With
 * `showDot={false}` the call site draws its own selected state.
 * @param {{ className?: string, dotClassName?: string, showDot?: boolean, children?: React.ReactNode | ((s: { isSelected: boolean, isDisabled: boolean }) => React.ReactNode) } & import('react-aria-components').RadioProps & Record<string, any>} props
 */
export function Radio({ className, dotClassName, showDot = true, children, ...rest }) {
  return (
    <RACRadio className={cn('group flex items-start gap-3 cursor-pointer data-[disabled]:cursor-not-allowed', className)} {...rest}>
      {(state) => (
        <>
          {showDot && (
            <span aria-hidden="true" className={cn(dotClass, dotClassName)}>
              {state.isSelected && <span className="h-2 w-2 rounded-full bg-on-action-secondary" />}
            </span>
          )}
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </RACRadio>
  );
}
