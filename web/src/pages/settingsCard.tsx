import type { Member, Subscription } from '@huntclub/shared';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@huntclub/ui/components/card';
import { cn } from '@huntclub/ui/lib/utils';
import { useId, type ReactNode } from 'react';

/** What Club settings reads besides the club; a list that failed to load is undefined. */
export interface SettingsDetails {
  members?: readonly Member[];
  subscription?: Subscription | null;
}

/** A settings section: a Card named by its h2 (and, in the danger zone, edged in destructive). */
export function SettingsCard(props: {
  title: string;
  description?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card className={cn(props.danger && 'border-destructive')}>
        <CardHeader>
          <CardTitle id={id} role="heading" aria-level={2}>
            {props.title}
          </CardTitle>
          {props.description ? <CardDescription>{props.description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="grid gap-3">{props.children}</CardContent>
      </Card>
    </section>
  );
}
