import { Button, type ButtonProps } from '@huntclub/ui/components/button';
import { Spinner } from '@huntclub/ui/components/spinner';
import type { ReactNode } from 'react';

/**
 * A Button that waits on its own request: while `busy` it shows the Spinner in place of its
 * icon and says what it is doing (`busyLabel`, "Saving…"), is aria-busy and aria-disabled, and
 * ignores clicks; it stays in the tab order and keeps its place, so focus is never lost.
 */
export function BusyButton({
  busy,
  busyLabel,
  icon,
  children,
  onClick,
  ...props
}: Omit<ButtonProps, 'asChild'> & { busy: boolean; busyLabel?: string; icon?: ReactNode }) {
  return (
    <Button
      {...props}
      aria-busy={busy || undefined}
      aria-disabled={busy || props['aria-disabled'] || undefined}
      onClick={(e) => {
        if (busy) e.preventDefault();
        else onClick?.(e);
      }}
    >
      {busy ? <Spinner /> : icon}
      {busy && busyLabel ? busyLabel : children}
    </Button>
  );
}
