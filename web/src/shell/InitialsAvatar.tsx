import { initialsFor } from '@huntclub/shared';
import { Avatar, AvatarFallback } from '@huntclub/ui/components/avatar';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';

/** A club's square shows its first two words' letters ("Oak Ridge Hunt Club": OR). */
const CLUB_INITIALS = 2;

/**
 * Initials on `--accent` (redesign spec 6.1): round 32 for a person, square for a club. The saved
 * initials win, else ones from the name ("?" when there is none). Decorative: the name is
 * always written beside it. `children` draws over its corner (the club's status dot).
 */
export function InitialsAvatar(props: {
  name: string;
  initials?: string;
  shape?: 'round' | 'square';
  className?: string;
  children?: ReactNode;
}) {
  const all = props.initials?.trim() || initialsFor(props.name) || '?';
  const initials = props.shape === 'square' ? all.slice(0, CLUB_INITIALS) : all;
  return (
    <span className={cn('relative inline-flex shrink-0', props.className)} aria-hidden="true">
      <Avatar shape={props.shape}>
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>
      {props.children}
    </span>
  );
}
