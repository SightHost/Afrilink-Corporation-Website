// @ts-check
// Drawer (EXPERIENCE.md "Modal, ConfirmDialog, Drawer"; DESIGN.md "Drawer"):
// a side panel on React Aria Components ModalOverlay + Modal + Dialog, so
// focus moves in on open and back to the trigger on close, focus is trapped,
// the page behind is inert, and Esc or a press on the backdrop closes it.
// `side="left"` holds navigation (the portal sidebar below lg); `right` is for
// quick edits. The panel carries its own surface classes via `className`.
import React from 'react';
import { Dialog as RACDialog, Modal, ModalOverlay } from 'react-aria-components';
import { cn } from '../lib/cn.js';

const sides = {
  left: 'left-0 animate-fade-in motion-reduce:animate-none',
  right: 'right-0 animate-fade-in motion-reduce:animate-none',
};

/**
 * @param {{
 *   isOpen: boolean,
 *   onOpenChange: (open: boolean) => void,
 *   side?: 'left' | 'right',
 *   'aria-label'?: string,
 *   'aria-labelledby'?: string,
 *   className?: string,
 *   children?: React.ReactNode | ((opts: { close: () => void }) => React.ReactNode),
 * }} props
 */
export function Drawer({ isOpen, onOpenChange, side = 'right', className, children, ...rest }) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={onOpenChange} isDismissable className="fixed inset-0 z-50 bg-overlay/70 backdrop-blur-sm">
      <Modal className={cn('fixed inset-y-0 flex w-[min(20rem,85vw)] outline-none', sides[side])}>
        <RACDialog className={cn('flex h-full w-full flex-col overflow-y-auto bg-surface text-text shadow-card-hover outline-none', className)} {...rest}>
          {children}
        </RACDialog>
      </Modal>
    </ModalOverlay>
  );
}
