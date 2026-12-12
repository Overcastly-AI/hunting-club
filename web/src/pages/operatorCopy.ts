// The Operator area's words: a plain module, so the job tests (e2e/) read them without the page.
import { ADMIN_PAGES } from '@huntclub/shared/app';
import { SHARE_APP, type ShareRef } from '@huntclub/shared/shareLinks';

/** The Operator area's words (the product owner's own views; read-only). */
export const OPERATOR_COPY = {
  title: ADMIN_PAGES.operator,
  description: 'What only the product owner sees. Nothing here changes a club.',
  messages: 'Contact messages',
  messagesNote: 'Sent from the contact page on the site, newest first. Reply by email.',
  emptyTitle: 'No contact messages yet',
  empty: 'When someone writes from the contact page, their message lands here.',
  older: 'Show older messages',
  loadingOlder: 'Loading older messages…',
  visits: 'Site visits',
  /** Under the heading: the span, and what is never counted. */
  visitsNote:
    'Page views on the public site, counted without cookies. Browsers that send Do Not Track or Global Privacy Control are never counted.',
  pagesCaption: 'Page views by page',
  page: 'Page',
  views: 'Views',
  eachDay: 'Each day',
  home: 'Home',
  invitePage: 'Invite page, count only',
  referrers: 'Sites that sent visitors',
  referrersCaption: 'Views by linking site',
  referrersNote: 'By site name. Visits typed in or from a bookmark have no linking site.',
  site: 'Site',
  noReferrers: 'No visits from another site yet.',
  shareLinks: 'Shared links opened',
  shareLinksCaption: 'Views by where the link was shared',
  shareLinksNote:
    'Views of a page opened from a tagged link. Only these three tags are counted, never who shared it.',
  sharedFrom: 'Shared from',
  /** Each source tag (SHARE_REFS), said as where the link came from. */
  shareSources: {
    share: `${SHARE_APP.action} in the app`,
    party: 'A party invite page',
    invite: 'A club invite page',
  } satisfies Record<ShareRef, string>,
  emptyVisitsTitle: 'No visits counted yet',
  emptyVisits: 'Each view of a page on the public site is counted here, by day.',
} as const;
