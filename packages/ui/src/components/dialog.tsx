import { X } from 'lucide-react';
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

/**
 * Dialog (redesign spec 5): max width 440, radius xl, `--card`, shadow-lg over the scrim. On the
 * native <dialog> (lib/modal.tsx), because Radix Dialog's scroll lock injects a <style> the CSP
 * blocks. Footer: secondary actions first, the main one last.
 */
export const Dialog = ModalRoot;
export const DialogTrigger = ModalTrigger;
export const DialogClose = ModalClose;

/** The centred modal panel: shared by Dialog and AlertDialog. */
export const modalPanel =
  'fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] overflow-y-auto rounded-xl border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-scrim open:animate-in open:fade-in-0 open:zoom-in-95';

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = 'Close',
  ...props
}: ModalContentProps & { showCloseButton?: boolean; closeLabel?: string }) {
  return (
    <ModalContent data-slot="dialog-content" className={cn(modalPanel, className)} {...props}>
      <div className="relative grid gap-4 p-6">
        {children}
        {showCloseButton ? (
          <ModalClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={closeLabel}
              data-slot="dialog-close"
              className="absolute top-3 right-3"
            >
              <X />
            </Button>
          </ModalClose>
        ) : null}
      </div>
    </ModalContent>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-1.5 pr-8 text-left', className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof ModalTitle>) {
  return (
    <ModalTitle
      data-slot="dialog-title"
      className={cn('m-0 text-sheet-title', className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof ModalDescription>) {
  return (
    <ModalDescription
      data-slot="dialog-description"
      className={cn('m-0 text-body text-muted-foreground', className)}
      {...props}
    />
  );
}
