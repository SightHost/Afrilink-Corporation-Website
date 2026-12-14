// @ts-check
// DelegateFields (EXPERIENCE.md "Domain components"): one delegate's name and
// email in a fieldset. Input ids are stable (`delegate-0-email`) so a page's
// error summary can link to them. Autofill tokens apply only to the buyer's
// own row; another delegate's row turns autofill off so the browser does not
// fill the buyer's details into it.
import React from 'react';
import { cn } from '../lib/cn.js';
import { Checkbox, TextInput } from '../primitives/Field.jsx';

/**
 * @typedef {{ firstName: string, lastName: string, email: string }} DelegateValue
 */

/**
 * @param {{
 *   index: number,
 *   value: DelegateValue,
 *   onChange: (next: DelegateValue) => void,
 *   isBuyer?: boolean,
 *   onIsBuyerChange?: (isBuyer: boolean) => void,
 *   showIsBuyer?: boolean,
 *   errors?: { firstName?: string, lastName?: string, email?: string },
 *   idPrefix?: string,
 *   className?: string,
 * }} props
 */
export function DelegateFields({ index, value, onChange, isBuyer = false, onIsBuyerChange, showIsBuyer, errors = {}, idPrefix, className }) {
  const base = `${idPrefix ?? 'delegate'}-${index}`;
  const showBuyerBox = showIsBuyer ?? (index === 0 && Boolean(onIsBuyerChange));
  /** @param {keyof DelegateValue} key */
  const set = (key) => (/** @type {string} */ v) => onChange({ ...value, [key]: v });
  return (
    <fieldset className={cn('min-w-0 space-y-4', className)}>
      <legend className="mb-2 text-title-sm text-text">
        Delegate {index + 1}
        {isBuyer && ' (you)'}
      </legend>
      {showBuyerBox && (
        <Checkbox isSelected={isBuyer} onChange={(v) => onIsBuyerChange?.(v)}>
          <span className="text-body-app text-text">This is me</span>
        </Checkbox>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput
          id={`${base}-firstName`}
          label="First name"
          value={value.firstName}
          onChange={set('firstName')}
          isRequired
          autoComplete={isBuyer ? 'given-name' : 'off'}
          error={errors.firstName}
        />
        <TextInput
          id={`${base}-lastName`}
          label="Last name"
          value={value.lastName}
          onChange={set('lastName')}
          isRequired
          autoComplete={isBuyer ? 'family-name' : 'off'}
          error={errors.lastName}
        />
      </div>
      <TextInput
        id={`${base}-email`}
        label="Email"
        type="email"
        value={value.email}
        onChange={set('email')}
        isRequired
        autoComplete={isBuyer ? 'email' : 'off'}
        error={errors.email}
      />
    </fieldset>
  );
}
