// The Operator area's words: a plain module, so the job tests (e2e/) read them without the page.
import { CLUB_SETTINGS } from '@huntclub/shared';
import { ADMIN_PAGES } from '@huntclub/shared/app';
import { errorText } from '@huntclub/shared/errorCopy';
import { SHARE_APP, type ShareRef } from '@huntclub/shared/shareLinks';
import type { FormSource } from '@huntclub/shared/siteForms';

/** The Operator area's words (the product owner's own views; only a pilot plan changes a club). */
export const OPERATOR_COPY = {
  title: ADMIN_PAGES.operator,
  description: 'What only the product owner sees. Only a pilot plan changes a club.',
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
  formSources: 'Beta list sign-ups by page',
  formSourcesCaption: 'Sign-ups by the page they were sent from',
  formSourcesNote:
    'Beta list forms sent from each page. Only the page is counted, never who signed up or what they chose.',
  sentFrom: 'Sent from',
  sends: 'Sign-ups',
  /** Each page a beta list form is on (FORM_SOURCES). */
  formPages: {
    home: 'Home',
    clubs: 'Clubs',
    features: 'Features',
    pricing: 'Pricing',
    download: 'Download',
    radios: 'Radios',
    about: 'About',
  } satisfies Record<FormSource, string>,
  emptyVisitsTitle: 'No visits counted yet',
  emptyVisits: 'Each view of a page on the public site is counted here, by day.',
} as const;

/** The Operator area's Pilot clubs: the clubs on a complimentary plan, and the form to give one. */
export const PILOT_COPY = {
  title: 'Pilot clubs',
  note: 'Clubs on the club plan free through a last day you choose: no card, nothing charged. After that day the plan ends like any other, and the club can subscribe.',
  listLabel: 'Pilot clubs by last day',
  lastDay: 'Last day',
  clubGone: 'Club deleted',
  emptyTitle: 'No pilot clubs yet',
  empty: 'Give a club a pilot plan below. It stays listed until its last day.',
  formTitle: 'Give a club a pilot plan',
  formNote:
    'A later last day moves a pilot club’s end. A club that pays through Stripe keeps its plan.',
  clubId: CLUB_SETTINGS.clubId.label,
  clubIdHint: 'The 36-character ID from the club’s admin, shown on their Club settings.',
  until: 'Last day',
  untilHint: 'Club features stay on through this day (UTC), up to two years out.',
  give: 'Give pilot plan',
  giving: 'Giving pilot plan…',
  given: (club: string, day: string) => `${club} is on a pilot plan through ${day}.`,
  badId: 'Enter the club ID: 36 letters, numbers and dashes.',
  badDay: 'Choose a last day from today to two years out.',
  notFound: 'No club has that ID. Check it with the club’s admin.',
  paying: 'That club pays through Stripe, so it keeps its plan.',
  failed: errorText('Could not give the pilot plan.'),
} as const;
