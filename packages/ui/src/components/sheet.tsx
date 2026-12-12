import { cva, type VariantProps } from 'class-variance-authority';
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
 * Sheet (redesign spec 5): a panel from an edge, right on desktop editors (360) and bottom on
 * phones (top radius 12). On the native <dialog> (lib/modal.tsx), like Dialog. The map's own
 * bottom sheet (peek, half, full) keeps its MapSheet logic; this is the modal one.
 */
export const Sheet = ModalRoot;
export const SheetTrigger = ModalTrigger;
export const SheetClose = ModalClose;

export const sheetVariants = cva(
  'fixed m-0 hidden max-h-none max-w-none flex-col gap-4 open:flex border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-scrim open:animate-in open:fade-in-0',
  {
    variants: {
      side: {
        right:
          'inset-y-0 right-0 left-auto h-dvh w-[min(var(--container-phone),100%)] border-l open:slide-in-from-right',
        left: 'inset-y-0 right-auto left-0 h-dvh w-[min(var(--container-phone),100%)] border-r open:slide-in-from-left',
        bottom:
          'inset-x-0 top-auto bottom-0 h-auto max-h-[88dvh] w-full rounded-t-xl border-t open:slide-in-from-bottom',
        // At most the dynamic viewport (Safari's toolbars showing), scrolling inside: a phone on
        // its side (734 x 343) is shorter than the site's menu.
        top: 'inset-x-0 top-0 bottom-auto h-auto max-h-dvh w-full border-b open:slide-in-from-top',
      },
    },
    defaultVariants: { side: 'right' },
  },
);

export function SheetContent({
  className,
  children,
  side,
  closeLabel = 'Close',
  ...props
}: ModalContentProps & VariantProps<typeof sheetVariants> & { closeLabel?: string }) {
  return (
    <ModalContent
      data-slot="sheet-content"
      data-side={side ?? 'right'}
      className={cn(sheetVariants({ side }), className)}
      {...props}
    >
      <div className="relative flex min-h-full flex-col gap-4 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        {children}
      </div>
      {/* Outside the scrolling body, so Close stays at the top right however far it scrolls. */}
      <ModalClose asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={closeLabel}
          data-slot="sheet-close"
          className="absolute top-3 right-3 z-2"
        >
          <X />
        </Button>
      </ModalClose>
    </ModalContent>
  );
}

/**
 * The title block. It stays at the top while the body scrolls under it (on the sheet's card),
 * beside Close, so a long sheet on a phone never loses its title or its way out.
 */
export function SheetHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('sticky top-0 z-1 flex flex-col gap-1.5 bg-card p-4 pr-14', className)}
      {...props}
    />
  );
}

export function SheetFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn('mt-auto flex flex-col gap-2 p-4', className)}
      {...props}
    />
  );
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof ModalTitle>) {
  return (
    <ModalTitle
      data-slot="sheet-title"
      className={cn('m-0 text-sheet-title', className)}
      {...props}
    />
  );
}

export function SheetDescription({ className, ...props }: ComponentProps<typeof ModalDescription>) {
  return (
    <ModalDescription
      data-slot="sheet-description"
      className={cn('m-0 text-small text-muted-foreground', className)}
      {...props}
    />
  );
}
