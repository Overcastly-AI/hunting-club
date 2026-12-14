// The modal under Dialog, AlertDialog and Sheet: the native <dialog> with showModal(), not
// Radix Dialog, whose scroll lock (react-remove-scroll) injects a <style> element that the
// Content-Security-Policy (style-src 'self') blocks. showModal() puts the dialog in the top
// layer and makes the rest of the page inert, so focus stays inside; Esc closes it (as Radix
// does), focus goes back to the control that opened it (quietly after a tap or click), and the page behind does not scroll
// (`html:has(:modal)` in styles.css). The API is shadcn's: Root, Trigger, Content, Title,
// Description, Close.
import * as Slot from 'radix-ui/slot';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { focusChosenRadio, focusInitial, focusQuietly, markQuiet } from './focus';
import { usePortalTheme } from './portalTheme';

interface ModalContext {
  open: boolean;
  setOpen: (open: boolean) => void;
  titleId: string;
  descriptionId: string;
}

const Context = createContext<ModalContext | null>(null);

function useModal(part: string): ModalContext {
  const value = useContext(Context);
  if (!value) throw new Error(`${part} must be inside its Dialog, AlertDialog or Sheet`);
  return value;
}

/**
 * Where a popover, menu or tooltip opened inside a modal portals to: the <dialog> itself, so it
 * shares the top layer (anything outside a modal <dialog> is inert and drawn under it).
 */
export const PortalContainer = createContext<HTMLElement | null>(null);
export const usePortalContainer = () => useContext(PortalContainer) ?? undefined;

export interface ModalRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: ReactNode;
}

/** Holds the open state (controlled with `open` and `onOpenChange`, or on its own). */
export function ModalRoot({ open, defaultOpen = false, onOpenChange, children }: ModalRootProps) {
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = open ?? own;
  const setOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setOwn(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );
  const id = useId();
  return (
    <Context.Provider
      value={{
        open: isOpen,
        setOpen,
        titleId: `${id}-title`,
        descriptionId: `${id}-description`,
      }}
    >
      {children}
    </Context.Provider>
  );
}

/** Opens the modal: a button, or its one child with `asChild`. */
export function ModalTrigger({
  asChild,
  onClick,
  ...props
}: ComponentProps<'button'> & { asChild?: boolean }) {
  const { open, setOpen } = useModal('A trigger');
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      type={asChild ? undefined : 'button'}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) setOpen(true);
      }}
      {...props}
    />
  );
}

/** Closes the modal: a button, or its one child with `asChild`. */
export function ModalClose({
  asChild,
  onClick,
  ...props
}: ComponentProps<'button'> & { asChild?: boolean }) {
  const { setOpen } = useModal('A close button');
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      type={asChild ? undefined : 'button'}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) setOpen(false);
      }}
      {...props}
    />
  );
}

export interface ModalContentProps extends Omit<ComponentProps<'dialog'>, 'open' | 'role'> {
  /** `alertdialog` asks for a decision: a click on the scrim does not close it. */
  role?: 'dialog' | 'alertdialog';
  /** Called when Esc is pressed; `preventDefault()` keeps it open. */
  onEscapeKeyDown?: (event: SyntheticEvent) => void;
}

/**
 * Opens the <dialog> as a modal while `open`, focusing its chosen control, and on close gives
 * focus back to the control that opened it: with its ring after the keyboard, quietly otherwise.
 */
function useShowModal(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  keyboard: RefObject<boolean>,
) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
    if (!dialog.open) {
      dialog.showModal();
      // showModal() focused the first control: in a radio group, its chosen one instead; or the
      // element marked to take it (a tall sheet's heading, so it opens at its top).
      focusChosenRadio(dialog);
      focusInitial(dialog);
    }
    keyboard.current = false;
    return () => {
      const quiet = !keyboard.current && !!opener?.isConnected;
      // WebKit's <dialog> gives focus back to the opener itself as it closes, shown as
      // `:focus-visible` (UAT 2026-12-06): quiet already, so no tooltip opens on it.
      const unmark = quiet ? markQuiet(opener) : null;
      if (dialog.open) dialog.close();
      // Back to the opener, also when the page removed the dialog with its content.
      if (!opener?.isConnected) return;
      if (keyboard.current) opener.focus();
      else {
        unmark?.();
        focusQuietly(opener);
      }
    };
  }, [open, ref, keyboard]);
}

/**
 * The <dialog>. It stays in the page while closed (its children do not), so the opener's
 * aria-controls can point at it. The scrim is its ::backdrop.
 */
export function ModalContent({
  role = 'dialog',
  onEscapeKeyDown,
  children,
  ...props
}: ModalContentProps) {
  const { open, setOpen, titleId, descriptionId } = useModal('Content');
  const portalTheme = usePortalTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const [container, setContainer] = useState<HTMLDialogElement | null>(null);
  // How it was last used: closed from the keyboard (Esc, Enter on Close) the opener shows its
  // focus ring again; closed by a tap or click it gets focus back quietly (no ring, no tooltip).
  const keyboard = useRef(false);

  useShowModal(ref, open, keyboard);

  return (
    <dialog
      ref={(node) => {
        ref.current = node;
        setContainer(node);
      }}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(e) => {
        // Esc: the caller may keep it open; otherwise React's state closes it (and runs the
        // focus return above). The browser never closes it on its own.
        onEscapeKeyDown?.(e);
        const kept = e.isDefaultPrevented();
        e.preventDefault();
        if (!kept) setOpen(false);
      }}
      onClick={(e) => {
        // Only a click on the scrim lands on the <dialog> itself: its content fills it.
        if (role === 'dialog' && e.target === e.currentTarget) setOpen(false);
      }}
      data-state={open ? 'open' : 'closed'}
      onKeyDownCapture={() => (keyboard.current = true)}
      onPointerDownCapture={() => (keyboard.current = false)}
      {...portalTheme}
      {...props}
    >
      {open ? (
        <PortalContainer.Provider value={container}>{children}</PortalContainer.Provider>
      ) : null}
    </dialog>
  );
}

export function ModalTitle({ asChild, ...props }: ComponentProps<'h2'> & { asChild?: boolean }) {
  const { titleId } = useModal('A title');
  const Comp = asChild ? Slot.Root : 'h2';
  return <Comp id={titleId} {...props} />;
}

export function ModalDescription({
  asChild,
  ...props
}: ComponentProps<'p'> & { asChild?: boolean }) {
  const { descriptionId } = useModal('A description');
  const Comp = asChild ? Slot.Root : 'p';
  return <Comp id={descriptionId} {...props} />;
}
