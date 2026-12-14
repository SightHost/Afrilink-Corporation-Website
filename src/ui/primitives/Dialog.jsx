// @ts-check
// Modal dialog (DESIGN.md `modal`, EXPERIENCE.md "Modal, ConfirmDialog,
// Drawer"). React Aria Components ModalOverlay + Modal + Dialog: focus moves
// in on open and back to the trigger on close, focus is trapped, the page
// behind is inert and does not scroll, Esc and a press on the backdrop close
// it unless `isDismissable` / `isKeyboardDismissDisabled` say otherwise.
import React from 'react';
import { Dialog as RACDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { cn } from '../lib/cn.js';

/** Navy overlay at 70% with a small blur, one value everywhere. */
export const overlayClass = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay/70 backdrop-blur-sm animate-fade-in';
export const panelClass = 'relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-modal bg-surface text-text shadow-card-hover outline-none';

/**
 * @param {{
 *   isOpen: boolean,
 *   onOpenChange: (open: boolean) => void,
 *   isDismissable?: boolean,
 *   isKeyboardDismissDisabled?: boolean,
 *   overlayClassName?: string,
 *   modalClassName?: string,
 *   className?: string,
 *   role?: 'dialog' | 'alertdialog',
 *   'aria-label'?: string,
 *   'aria-labelledby'?: string,
 *   children?: React.ReactNode | ((opts: { close: () => void }) => React.ReactNode),
 * } & Record<string, any>} props
 *   `overlayClassName` merges onto the backdrop, `className` onto the panel
 *   (the dialog element), `modalClassName` onto the wrapper between them
 *   (rarely needed; it spans the overlay's content box and centres the panel).
 */
export function Dialog({
  isOpen,
  onOpenChange,
  isDismissable = true,
  isKeyboardDismissDisabled = false,
  overlayClassName,
  modalClassName,
  className,
  role = 'dialog',
  children,
  ...rest
}) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={isKeyboardDismissDisabled}
      className={cn(overlayClass, overlayClassName)}
    >
      <Modal className={cn('flex w-full justify-center outline-none pointer-events-none', modalClassName)}>
        <RACDialog role={role} className={cn(panelClass, 'pointer-events-auto', className)} {...rest}>
          {children}
        </RACDialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Dialog title; RAC links it to the dialog as its accessible name. */
export function DialogTitle(/** @type {{ className?: string, level?: number, children?: React.ReactNode } & Record<string, any>} */ { className, level = 2, ...rest }) {
  return <Heading slot="title" level={level} className={cn('text-title text-text', className)} {...rest} />;
}
