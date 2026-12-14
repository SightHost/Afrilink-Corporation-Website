// @ts-check
// Card shell (DESIGN.md `card`): white surface, subtle border, 12px corners,
// resting shadow. `className` merges last, so marketing call sites keep their
// own radius, padding or background.
import React from 'react';
import { cn } from '../lib/cn.js';

export const cardVariants = {
  default: 'bg-surface text-text border border-border-subtle shadow-card',
  muted: 'bg-surface-muted text-text border border-border-subtle',
  inverse: 'bg-surface-inverse text-text-on-inverse',
  /** No colours or border: layout and radius only (marketing migration path). */
  plain: '',
};
const paddings = { none: '', sm: 'p-4', md: 'p-6', lg: 'p-8' };

/**
 * @param {{
 *   as?: React.ElementType,
 *   variant?: keyof typeof cardVariants,
 *   padding?: keyof typeof paddings,
 *   interactive?: boolean,
 *   className?: string,
 *   ref?: React.Ref<any>,
 *   children?: React.ReactNode,
 * } & Record<string, any>} props
 */
export function Card({ as: Tag = 'div', variant = 'default', padding = 'none', interactive = false, className, children, ...rest }) {
  return (
    <Tag
      className={cn('rounded-card', cardVariants[variant], paddings[padding], interactive && 'transition-shadow duration-300 hover:shadow-card-hover', className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** @param {{ as?: React.ElementType, className?: string, children?: React.ReactNode } & Record<string, any>} props */
export function CardHeader({ as: Tag = 'div', className, ...rest }) {
  return <Tag className={cn('px-6 pt-6', className)} {...rest} />;
}
/** @param {{ as?: React.ElementType, className?: string, children?: React.ReactNode } & Record<string, any>} props */
export function CardBody({ as: Tag = 'div', className, ...rest }) {
  return <Tag className={cn('p-6', className)} {...rest} />;
}
/** @param {{ as?: React.ElementType, className?: string, children?: React.ReactNode } & Record<string, any>} props */
export function CardFooter({ as: Tag = 'div', className, ...rest }) {
  return <Tag className={cn('px-6 pb-6', className)} {...rest} />;
}
/** @param {{ as?: React.ElementType, className?: string, children?: React.ReactNode } & Record<string, any>} props */
export function CardMedia({ as: Tag = 'div', className, ...rest }) {
  return <Tag className={cn('overflow-hidden rounded-t-[inherit]', className)} {...rest} />;
}

Card.Header = CardHeader;
Card.Body = CardBody;
Card.Footer = CardFooter;
Card.Media = CardMedia;
