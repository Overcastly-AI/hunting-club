// The shell's navigation: its landmarks' names and which pages each part of it lists.
import { isOperatorPage, PAGES } from './routes';

/** The sidebar's navigation, and the phone's tab bar (only one shows at a time). */
export const ADMIN_NAV_LABEL = 'Club admin';
export const TAB_BAR_LABEL = 'Club admin tabs';
export const SIDEBAR_TOGGLE_LABEL = 'Toggle sidebar';

/** The Operator area's pages (operators only): a group and a More sheet section of their own. */
export const OPERATOR_PAGES = PAGES.filter(isOperatorPage);
export const OPERATOR_GROUP = 'Operator';

/** The sidebar's groups (redesign spec 6.1), in PAGES order; Operator only for operators. */
export const GROUPS = [
  { label: 'Club', pages: PAGES.filter((p) => !('plan' in p) && !isOperatorPage(p)) },
  // Billing is the club's plan, not the signed-in person's account (UI Director, 2026-12-11).
  { label: 'Club plan', pages: PAGES.filter((p) => 'plan' in p) },
  { label: OPERATOR_GROUP, pages: OPERATOR_PAGES, operator: true },
] as const;
/** The More sheet's list of pages; Club settings is the row under the club's own (ClubRows). */
export const IN_MORE = PAGES.filter(
  (p) => 'inMore' in p && !('clubRow' in p) && !isOperatorPage(p),
);
export const CLUB_ROWS = PAGES.filter((p) => 'clubRow' in p);
