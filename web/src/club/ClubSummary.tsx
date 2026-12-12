import { cn } from '@huntclub/ui/lib/utils';
import { ChevronRight } from 'lucide-react';
import { subscriptionLabel } from '../billingStatus';
import { panelSection } from '../map/classes';
import { listRow } from '../shell/listRow';
import { pageHref } from '../shell/routes';
import { type ClubDetails } from './clubDetails';
import { SectionHead } from './SectionHead';

/**
 * Members and the subscription at a glance, each a 40 px row linking to its page (the stand and
 * zone counts are Stands and zones' own line).
 */
export function ClubSummary({ details }: { details: ClubDetails }) {
  const rows: { href: string; label: string; value: string }[] = [
    ...(details.members
      ? [{ href: pageHref('roster'), label: 'Members', value: String(details.members.length) }]
      : []),
    ...(details.subscription !== undefined
      ? [
          {
            href: pageHref('billing'),
            label: 'Subscription',
            value: subscriptionLabel(details.subscription),
          },
        ]
      : []),
  ];
  return (
    <section className={cn(panelSection, 'grid gap-1')} aria-labelledby="club-summary">
      <SectionHead id="club-summary" title="The club" />
      <ul className="m-0 -mx-2 grid list-none p-0" aria-label="Club summary">
        {rows.map((row) => (
          <li key={row.label}>
            <a className={listRow} href={row.href}>
              <span className="flex-1 text-muted-foreground">{row.label}</span>{' '}
              <span className="tabular-nums">{row.value}</span>
              <ChevronRight aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
