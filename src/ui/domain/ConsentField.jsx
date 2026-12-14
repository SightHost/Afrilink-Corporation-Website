// @ts-check
// ConsentField (EXPERIENCE.md "Domain components", INV-10): the marketing
// opt-in. Never pre-ticked. The wording version travels with the answer so the
// server stores exactly what the person agreed to.
import React from 'react';
import { Checkbox } from '../primitives/Field.jsx';

export const CONSENT_WORDING = 'Email me about future Afrilink events. You can unsubscribe at any time.';
export const CONSENT_WORDING_VERSION = 'event-invitations-2026-12';

/**
 * @param {{ wordingVersion: string, checked: boolean, onChange: (checked: boolean) => void, className?: string }} props
 */
export function ConsentField({ wordingVersion, checked, onChange, className }) {
  return (
    <div data-wording-version={wordingVersion} className={className}>
      <Checkbox isSelected={checked === true} onChange={onChange}>
        <span className="text-body-app text-text">{CONSENT_WORDING}</span>
      </Checkbox>
    </div>
  );
}
