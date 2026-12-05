import { UNDO_WINDOW_MS } from '@huntclub/shared';
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider as ToastRoot,
  ToastTitle,
  ToastViewport,
} from '@huntclub/ui/components/toast';
import { CircleAlert, CircleCheck, Info, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type ToastTone = 'success' | 'danger' | 'info';

export interface ToastMessage {
  tone: ToastTone;
  title: string;
  description?: string;
  /** One button that acts on what the toast says (Undo): the toast stays UNDO_WINDOW_MS. */
  action?: { label: string; onAction: () => void };
}

/** How long a toast stays, in ms (paused on hover and focus). */
export const TOAST_DURATION_MS = 5000;

/** Each tone's icon and the kit Toast's variant: a toast carries an icon and a word. */
const TONES: Record<
  ToastTone,
  { icon: LucideIcon; variant: 'success' | 'destructive' | 'default' }
> = {
  success: { icon: CircleCheck, variant: 'success' },
  danger: { icon: CircleAlert, variant: 'destructive' },
  info: { icon: Info, variant: 'default' },
};

let nextToastId = 0;

/** A danger toast's body: an alert, and excluded from the Radix status announcement. */
const DANGER_BODY = { role: 'alert', 'data-radix-toast-announce-exclude': '' } as const;

const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);

/** Shows a toast: `useToast()({ tone: 'success', title: 'Stand saved' })`. */
export function useToast(): (message: ToastMessage) => void {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider');
  return show;
}

/**
 * The admin's toasts on the kit Toast (Radix: passes the strict CSP): bottom right on a desktop,
 * above the tab bar on a phone, 5 s, Esc or Dismiss closes one. Radix announces each through its
 * own status region; a danger toast is an alert instead (role="alert" on its body, left out of the
 * Radix announcement so it is read once).
 */
export function ToastProvider(props: { children: ReactNode }) {
  const [toasts, setToasts] = useState<(ToastMessage & { id: number })[]>([]);
  const show = useCallback((message: ToastMessage) => {
    const id = (nextToastId += 1);
    setToasts((list) => [...list, { ...message, id }]);
  }, []);
  const remove = (id: number) => setToasts((list) => list.filter((t) => t.id !== id));
  return (
    <ToastContext.Provider value={show}>
      <ToastRoot duration={TOAST_DURATION_MS} label="Notification">
        {props.children}
        {toasts.map((t) => {
          const { icon: Icon, variant } = TONES[t.tone];
          return (
            <Toast
              key={t.id}
              variant={variant}
              type={t.tone === 'danger' ? 'foreground' : 'background'}
              {...(t.action ? { duration: UNDO_WINDOW_MS } : {})}
              onOpenChange={(open) => (open ? undefined : remove(t.id))}
            >
              <Icon aria-hidden />
              <div
                className="grid min-w-0 flex-1 gap-0.5"
                {...(t.tone === 'danger' ? DANGER_BODY : {})}
              >
                <ToastTitle>{t.title}</ToastTitle>
                {t.description ? <ToastDescription>{t.description}</ToastDescription> : null}
              </div>
              {t.action ? (
                <ToastAction altText={t.action.label} onClick={t.action.onAction}>
                  {t.action.label}
                </ToastAction>
              ) : null}
              <ToastClose />
            </Toast>
          );
        })}
        <ToastViewport />
      </ToastRoot>
    </ToastContext.Provider>
  );
}
