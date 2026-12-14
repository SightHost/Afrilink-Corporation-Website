// @ts-check
// PayFastButton (EXPERIENCE.md "Domain components", "Voice and tone"): the
// one primary action on the review step, "Pay R 7 000,00 with PayFast" with a
// lock icon. While the redirect form posts it shows a spinner and blocks
// further presses.
import React from 'react';
import { Lock } from 'lucide-react';
import { formatCents } from '../lib/money.js';
import { Button } from '../primitives/Button.jsx';

/**
 * @param {{ amountCents: number, isRedirecting: boolean, onPress: () => void, fullWidth?: boolean, className?: string }} props
 */
export function PayFastButton({ amountCents, isRedirecting, onPress, fullWidth = false, className }) {
  return (
    <Button
      variant="primary"
      size="lg"
      loading={isRedirecting}
      leadingIcon={<Lock aria-hidden="true" className="h-4 w-4" />}
      onPress={() => onPress()}
      fullWidth={fullWidth}
      className={className}
    >
      {isRedirecting ? 'Redirecting to PayFast…' : `Pay ${formatCents(amountCents)} with PayFast`}
    </Button>
  );
}
