import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import {
  ModalClose,
  ModalContent,
  ModalDescription,
  ModalRoot,
  ModalTitle,
  ModalTrigger,
  type ModalContentProps,
} from '../lib/modal';
import { Button } from './button';
import { DialogFooter, DialogHeader, modalPanel } from './dialog';

/**
 * AlertDialog: a decision (Remove member, Delete stand). role="alertdialog", and a click on the
 * scrim does not close it; Esc and Cancel do. On the native <dialog> (lib/modal.tsx), like Dialog.
 */
export const AlertDialog = ModalRoot;
export const AlertDialogTrigger = ModalTrigger;

export function AlertDialogContent({
  className,
  children,
  ...props
}: Omit<ModalContentProps, 'role'>) {
  return (
    <ModalContent
      role="alertdialog"
      data-slot="alert-dialog-content"
      className={cn(modalPanel, className)}
      {...props}
    >
      <div className="grid gap-4 p-6">{children}</div>
    </ModalContent>
  );
}

export const AlertDialogHeader = (props: ComponentProps<typeof DialogHeader>) => (
  <DialogHeader
    data-slot="alert-dialog-header"
    {...props}
    className={cn('pr-0', props.className)}
  />
);
export const AlertDialogFooter = (props: ComponentProps<typeof DialogFooter>) => (
  <DialogFooter data-slot="alert-dialog-footer" {...props} />
);

export function AlertDialogTitle({ className, ...props }: ComponentProps<typeof ModalTitle>) {
  return (
    <ModalTitle
      data-slot="alert-dialog-title"
      className={cn('m-0 text-sheet-title', className)}
      {...props}
    />
  );
}

export function AlertDialogDescription({
  className,
  ...props
}: ComponentProps<typeof ModalDescription>) {
  return (
    <ModalDescription
      data-slot="alert-dialog-description"
      className={cn('m-0 text-body text-muted-foreground', className)}
      {...props}
    />
  );
}

/** The confirming action (a Button; `variant="destructive"` for a destructive one). It closes the dialog. */
export function AlertDialogAction(props: ComponentProps<typeof Button>) {
  return (
    <ModalClose asChild>
      <Button data-slot="alert-dialog-action" {...props} />
    </ModalClose>
  );
}

export function AlertDialogCancel({
  variant = 'outline',
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <ModalClose asChild>
      <Button data-slot="alert-dialog-cancel" variant={variant} {...props} />
    </ModalClose>
  );
}
