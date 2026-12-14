import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '../ui/index.js';

/**
 * @deprecated Use `Button` from src/ui. Thin wrapper kept so the corporate
 * pages' call sites and look stay the same (AD-21); the orange variant now
 * carries a navy label (INV-14).
 *
 * Legacy variant → src/ui Button variant:
 *   orange → glass-orange, outline → glass-light, outline-light → glass-dark,
 *   gold → glass-gold, ghost → plain + the old ghost classes.
 */
const VARIANTS = {
  orange: 'glass-orange',
  outline: 'glass-light',
  'outline-light': 'glass-dark',
  gold: 'glass-gold',
  ghost: 'plain',
};

// Pill buttons, sentence case, 600 weight: matches afrilinkbuilding.co.za
const BASE = 'inline-flex items-center justify-center font-semibold tracking-[0.015em] rounded-full group relative overflow-hidden text-center';
const SIZES = {
  sm: 'text-sm px-4 py-2 gap-2',
  md: 'text-base px-[23px] py-[11px] gap-2.5',
  lg: 'text-base px-8 py-3.5 gap-3',
  xl: 'text-lg px-10 py-4 gap-3',
};
const GHOST = 'bg-transparent text-afrilink-fg hover:text-afrilink-orange-strong border border-transparent transition-colors duration-300';

export default function CTAButton({
  children,
  onClick,
  href,
  variant = 'orange',
  size = 'md',
  className = '',
  icon = true,
  disabled = false,
  type = 'button',
  ...rest
}) {
  return (
    <Button
      variant={VARIANTS[variant] ?? 'glass-orange'}
      size={size}
      href={href}
      type={type}
      onPress={onClick}
      isDisabled={href ? undefined : disabled}
      className={`${BASE} ${SIZES[size]} ${variant === 'ghost' ? GHOST : ''} ${disabled && !href ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
      {...rest}
    >
      <span className="relative z-10 inline-flex items-center">{children}</span>
      {icon && (
        <ArrowRight aria-hidden="true" className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5 relative z-10 shrink-0" />
      )}
    </Button>
  );
}
