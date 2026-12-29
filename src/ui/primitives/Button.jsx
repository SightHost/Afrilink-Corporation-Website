// @ts-check
// Button (AD-21, INV-14). Built on React Aria Components, so mouse, touch,
// pen and keyboard all press the same way. With `href` it renders a link.
import React, { useCallback } from 'react';
import { Button as RACButton, Link as RACLink } from 'react-aria-components';
import { cn } from '../lib/cn.js';
import { Spinner } from './Spinner.jsx';

/** Visible focus ring: 2px navy, 2px offset, gold halo (DESIGN.md "Focus ring"). */
export const focusRing =
  'outline-none data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring';
/** Focus ring on navy or photographic surfaces: gold. */
export const focusRingInverse =
  'outline-none data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-focus-ring-inverse';
const halo = 'data-[focus-visible]:ring-4 data-[focus-visible]:ring-focus-halo/35';

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[0.015em] text-center select-none cursor-pointer data-[disabled]:cursor-not-allowed data-[pending]:cursor-wait';
/** Solid variants only: on glass it would replace .btn-glass's transform/shadow transition. */
const colorTransition = 'transition-colors duration-200';

/**
 * Colour classes per variant. Each semantic variant names its label and fill
 * tokens (`text-*` / `bg-*`), which the contrast test reads. Glass variants
 * keep the .btn-glass look from src/index.css (marketing over photography
 * only); their fill is drawn by CSS, so `buttonVariantSurfaces` names it.
 * `plain` has no colours: marketing call sites keep their own classes
 * (migration path only; new code uses a semantic variant).
 */
export const buttonVariants = {
  primary: `bg-action-primary text-on-action-primary data-[hovered]:bg-action-primary-hover ${halo}`,
  secondary: `bg-action-secondary text-on-action-secondary data-[hovered]:bg-afrilink-fg-80 ${halo}`,
  outline: `bg-surface text-text border border-border-input data-[hovered]:bg-surface-muted ${halo}`,
  ghost: `bg-transparent text-text data-[hovered]:bg-surface-muted ${halo}`,
  destructive: `bg-action-danger text-on-action-danger ${halo}`,
  link: 'text-text-link underline-offset-2 data-[hovered]:underline rounded-sm',
  'glass-orange': 'btn-glass btn-glass-orange text-on-action-primary',
  'glass-light': 'btn-glass btn-glass-light text-text',
  'glass-dark': 'btn-glass text-text-on-inverse',
  'glass-gold': 'btn-glass btn-glass-gold text-text',
  plain: '',
};

/** Fill token behind variants whose background is not a `bg-*` class. */
export const buttonVariantSurfaces = {
  link: 'surface',
  ghost: 'surface',
  'glass-orange': 'action-primary',
  'glass-light': 'surface',
  'glass-dark': 'surface-inverse',
  'glass-gold': 'afrilink-gold',
};

/** Disabled look for the solid variants (not opacity alone). */
const disabledSolid = 'data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-fg data-[disabled]:border-transparent';

export const buttonSizes = {
  sm: 'min-h-control-sm text-sm px-4 py-2',
  md: 'min-h-control-md text-base px-[23px] py-[9px]',
  lg: 'min-h-control-lg text-base px-8 py-3 gap-3',
  xl: 'min-h-control-lg text-lg px-10 py-4 gap-3',
};
const iconOnlySizes = { sm: 'w-9 h-9 p-0', md: 'w-11 h-11 p-0', lg: 'w-[52px] h-[52px] p-0', xl: 'w-[52px] h-[52px] p-0' };

/**
 * @typedef {keyof typeof buttonVariants} ButtonVariant
 * @typedef {object} ButtonProps
 * @property {ButtonVariant} [variant] default 'primary'
 * @property {'sm' | 'md' | 'lg' | 'xl'} [size] default 'md' ('plain' gets no size classes unless given)
 * @property {boolean} [loading] spinner, aria-busy, blocks presses (a loading link is disabled)
 * @property {boolean} [iconOnly] square button; requires aria-label
 * @property {React.ReactNode} [leadingIcon]
 * @property {React.ReactNode} [trailingIcon] forward navigation only
 * @property {string} [href] renders a link styled as a button
 * @property {string} [target]
 * @property {string} [rel]
 * @property {boolean} [fullWidth]
 * @property {'button' | 'submit' | 'reset'} [type] default 'button'
 * @property {(e: import('react-aria-components').PressEvent) => void} [onPress]
 * @property {(e: import('react-aria-components').PressEvent) => void} [onClick] legacy alias of onPress; receives a PressEvent (propagation is already stopped)
 * @property {boolean} [isDisabled]
 * @property {boolean} [disabled] legacy alias of isDisabled
 * @property {string} [className] merged last, so call-site classes win
 * @property {boolean} [excludeFromTabOrder] use instead of tabIndex={-1} (React Aria manages tabIndex)
 * @property {string} [title] tooltip text (React Aria does not forward it, so it is set on the element)
 * @property {React.Ref<any>} [ref]
 * @property {React.ReactNode} [children]
 */

/**
 * @param {ButtonProps & Record<string, any>} props
 */
export function Button({
  variant = 'primary',
  size,
  loading = false,
  iconOnly = false,
  leadingIcon,
  trailingIcon,
  href,
  fullWidth = false,
  type = 'button',
  onPress,
  onClick,
  isDisabled,
  disabled,
  className,
  children,
  ref,
  title,
  ...rest
}) {
  // React Aria filters `title` out of the DOM props; set it on the element.
  const mergedRef = useCallback(
    (/** @type {HTMLElement | null} */ el) => {
      if (el) {
        if (title) el.setAttribute('title', title);
        else el.removeAttribute('title');
        // React Aria also drops aria-busy; a loading button says it is busy.
        if (loading) el.setAttribute('aria-busy', 'true');
        else el.removeAttribute('aria-busy');
      }
      if (typeof ref === 'function') ref(el);
      else if (ref) /** @type {React.MutableRefObject<any>} */ (ref).current = el;
    },
    [ref, title, loading],
  );
  if (iconOnly && !rest['aria-label'] && !rest['aria-labelledby']) {
    const msg = 'src/ui Button: iconOnly buttons need an aria-label.';
    if (import.meta.env?.DEV) throw new Error(msg);
    console.error(msg);
  }
  const press = onPress ?? onClick;
  const isPlain = variant === 'plain';
  const isGlass = variant.startsWith('glass');
  const sizeKey = size ?? (isPlain ? undefined : 'md');
  const classes = cn(
    isPlain ? 'cursor-pointer data-[disabled]:cursor-not-allowed' : base,
    !isPlain && !isGlass && colorTransition,
    variant === 'glass-dark' ? focusRingInverse : focusRing,
    buttonVariants[variant],
    !isPlain && !isGlass && variant !== 'link' && disabledSolid,
    isGlass && 'data-[disabled]:opacity-50',
    sizeKey && variant !== 'link' && (iconOnly ? iconOnlySizes[sizeKey] : buttonSizes[sizeKey]),
    fullWidth && 'w-full',
    className,
  );
  const content = (
    <>
      {loading ? <Spinner /> : leadingIcon}
      {children}
      {!loading && trailingIcon}
    </>
  );

  if (href) {
    return (
      <RACLink ref={mergedRef} href={href} onPress={press} isDisabled={(isDisabled ?? disabled) || loading} className={classes} {...rest}>
        {content}
      </RACLink>
    );
  }
  return (
    <RACButton
      ref={mergedRef}
      type={type}
      onPress={press}
      isDisabled={isDisabled ?? disabled}
      isPending={loading}
      className={classes}
      {...rest}
    >
      {content}
    </RACButton>
  );
}
