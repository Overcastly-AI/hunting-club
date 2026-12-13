// The phone's More sheet (redesign spec 6.2): the club and its settings, the pages the tab bar has
// no room for, the Operator area for operators, and the account.
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@huntclub/ui/components/sheet';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BillingAlert } from '../billingStatus';
import { AccountPanel, type AccountProps } from './Account';
import { AlertBadge, AlertReason } from './billingAlertMarks';
import { ClubRows } from './ClubRows';
import type { SwitcherState } from './clubIdentity';
import { listRow } from './listRow';
import { pageHref, type AdminPage, type PagePath } from './routes';
import { CLUB_ROWS, IN_MORE, OPERATOR_GROUP, OPERATOR_PAGES } from './shellNav';
import { MORE_LABEL } from './tabBar';

interface MoreSheetProps {
  /** The sheet's element id (the More tab controls it). */
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  path: PagePath | null;
  alert: BillingAlert | undefined;
  operator: boolean;
  switcher: SwitcherState;
  account: AccountProps;
}

export function MoreSheet(props: MoreSheetProps) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent id={props.id} side="bottom">
        <SheetHeader>
          <SheetTitle>{MORE_LABEL}</SheetTitle>
        </SheetHeader>
        <MoreSheetBody {...props} />
      </SheetContent>
    </Sheet>
  );
}

function MoreSheetBody(props: MoreSheetProps) {
  const { id, path } = props;
  const close = () => props.onOpenChange(false);
  return (
    <div className="grid gap-4 px-4 pb-4">
      {/* The club first, and under it its settings (UI Director, 2026-12-11): two
            taps from any page to the club's name field. */}
      <SheetSection id={`${id}-club`} title="Club" className="grid gap-1">
        <ClubRows
          state={props.switcher}
          onLeave={close}
          settings={CLUB_ROWS.map((page) => (
            <MoreLink
              key={page.path}
              page={page}
              current={page.path === path}
              chevron
              onClick={close}
            />
          ))}
        />
      </SheetSection>
      <nav aria-label="More pages">
        <ul className="m-0 grid list-none p-0">
          {IN_MORE.map((page) => (
            <li key={page.path}>
              <MoreLink
                page={page}
                current={page.path === path}
                alert={page.path === 'billing' ? props.alert : undefined}
                onClick={close}
              />
            </li>
          ))}
        </ul>
      </nav>
      {props.operator ? (
        <SheetSection id={`${id}-operator`} title={OPERATOR_GROUP} className="grid gap-1">
          {OPERATOR_PAGES.map((page) => (
            <MoreLink key={page.path} page={page} current={page.path === path} onClick={close} />
          ))}
        </SheetSection>
      ) : null}
      <SheetSection id={`${id}-account`} title="Account" className="grid gap-2">
        <AccountPanel {...props.account} />
      </SheetSection>
    </div>
  );
}

/** A section of the sheet, named by its heading. */
function SheetSection(props: {
  id: string;
  title: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={props.id} className={props.className}>
      <h3 id={props.id} className="m-0 text-section-head text-muted-foreground">
        {props.title}
      </h3>
      {props.children}
    </section>
  );
}

/**
 * A page in the More sheet: a 48 row with its icon and name, and Billing's Badge; Club settings
 * ends in a chevron (it opens the club's own settings, under the club's row).
 */
function MoreLink(props: {
  page: AdminPage;
  current: boolean;
  alert?: BillingAlert | undefined;
  chevron?: boolean;
  onClick: () => void;
}) {
  const { page, alert } = props;
  const Icon = page.icon;
  return (
    <a
      className={listRow}
      href={pageHref(page.path)}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      <Icon aria-hidden />
      <span className="flex-1">
        {page.label}
        {alert ? <AlertReason alert={alert} /> : null}
      </span>
      {alert ? <AlertBadge alert={alert} /> : null}
      {props.chevron ? <ChevronRight aria-hidden /> : null}
    </a>
  );
}
