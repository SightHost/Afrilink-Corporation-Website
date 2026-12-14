// @ts-check
// Table on React Aria Components (grid semantics, keyboard navigation, row
// selection). Cream header row, subtle row dividers, orange-tint selection.
import React from 'react';
import {
  Cell as RACCell,
  Column as RACColumn,
  Row as RACRow,
  Table as RACTable,
  TableBody as RACTableBody,
  TableHeader as RACTableHeader,
} from 'react-aria-components';
import { cn } from '../lib/cn.js';

/** @param {{ className?: string } & import('react-aria-components').TableProps & Record<string, any>} props */
export function Table({ className, ...rest }) {
  return <RACTable className={cn('w-full border-collapse text-body-sm text-text', className)} {...rest} />;
}
/** @param {{ className?: string } & Record<string, any>} props */
export function TableHeader({ className, ...rest }) {
  return <RACTableHeader className={cn('bg-surface-muted text-text-secondary', className)} {...rest} />;
}
/** @param {{ className?: string, align?: 'start' | 'end' } & Record<string, any>} props */
export function Column({ className, align = 'start', ...rest }) {
  return (
    <RACColumn
      className={cn('px-4 py-3 text-label font-semibold outline-none data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:outline-focus-ring', align === 'end' ? 'text-right' : 'text-left', className)}
      {...rest}
    />
  );
}
/** @param {{ className?: string } & Record<string, any>} props */
export function TableBody({ className, ...rest }) {
  return <RACTableBody className={className} {...rest} />;
}
/** @param {{ className?: string } & Record<string, any>} props */
export function Row({ className, ...rest }) {
  return (
    <RACRow
      className={cn('border-b border-border-subtle outline-none data-[selected]:bg-afrilink-orange-tint data-[focus-visible]:outline data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-focus-ring', className)}
      {...rest}
    />
  );
}
/** @param {{ className?: string, align?: 'start' | 'end' } & Record<string, any>} props */
export function Cell({ className, align = 'start', ...rest }) {
  return <RACCell className={cn('px-4 py-3 outline-none', align === 'end' && 'text-right tabular-nums', className)} {...rest} />;
}
