import { cn } from '@huntclub/ui/lib/utils';
import { BILLING_ALERT_STATUS, type BillingAlert } from '../billingStatus';
import { STATUSES } from '../components/StatusBadge';
import { AlertReason } from './billingAlertMarks';
import { TAB_BAR_FRAME, TAB_BAR_ROW } from './layout';
import { pageHref, type AdminPage, type PagePath } from './routes';
import { TAB_BAR_LABEL } from './shellNav';
import { MORE_LABEL, MoreIcon, TabMark, TABS, tabClass } from './tabBar';
import { TONE_DOT } from './tones';

/** The More tab's sheet: whether it is open, its element's id, and how to open it. */
export interface MoreTabState {
  open: boolean;
  id: string;
  onOpen: () => void;
}

/**
 * The phone's tab bar (redesign spec 6.2): 56 tall plus the home indicator's inset, on the page
 * fill with a 1 px top border; My club, Roster, Stands, Harvests and More share the width.
 */
export function ShellTabBar(props: {
  path: PagePath | null;
  alert: BillingAlert | undefined;
  currentInMore: AdminPage | undefined;
  more: MoreTabState;
}) {
  return (
    <nav aria-label={TAB_BAR_LABEL} data-slot="shell-tab-bar" className={TAB_BAR_FRAME}>
      <ul className={TAB_BAR_ROW}>
        {TABS.map((page) => {
          const Icon = page.icon;
          const current = page.path === props.path;
          return (
            <li key={page.path}>
              <a
                className={tabClass}
                href={pageHref(page.path)}
                aria-current={current ? 'page' : undefined}
              >
                {current ? <TabMark /> : null}
                <Icon aria-hidden />
                {page.label}
              </a>
            </li>
          );
        })}
        <li>
          <MoreTab alert={props.alert} currentInMore={props.currentInMore} more={props.more} />
        </li>
      </ul>
    </nav>
  );
}

/** The tab bar's last slot: opens the More sheet, with Billing's dot when it needs you. */
function MoreTab(props: {
  alert: BillingAlert | undefined;
  currentInMore: AdminPage | undefined;
  more: MoreTabState;
}) {
  const { alert, currentInMore } = props;
  return (
    <button
      type="button"
      className={tabClass}
      data-current={currentInMore ? true : undefined}
      aria-haspopup="dialog"
      aria-expanded={props.more.open}
      aria-controls={props.more.id}
      onClick={props.more.onOpen}
    >
      {currentInMore ? <TabMark /> : null}
      <span className="relative">
        <MoreIcon aria-hidden />
        {alert ? (
          <span
            aria-hidden="true"
            className={cn(
              'absolute -top-0.5 -right-1 size-2 rounded-full ring-2 ring-background',
              TONE_DOT[STATUSES[BILLING_ALERT_STATUS[alert]].tone],
            )}
          />
        ) : null}
      </span>
      {MORE_LABEL}
      {alert ? <AlertReason alert={alert} /> : null}
      {/* The current page stays named on the tab bar when it lives in More. */}
      {currentInMore ? (
        <span className="sr-only">, current page: {currentInMore.label}</span>
      ) : null}
    </button>
  );
}
