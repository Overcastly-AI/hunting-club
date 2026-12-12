// Share links (launch order B3, and the rename note's share line): the one source of the words the
// app's share sheet sends, the link it sends, and the source tags a shared link carries
// (`?ref=share`). The public site's visit count (./siteAnalytics) keeps a tag only when it is one
// of SHARE_REFS: anything else in the query is never sent or kept.
//
// No imports but ./app: this module is bundled into the small scripts on the site's pages.
import { APP_NAME, webOrigin, type WEB_DOMAINS } from './app';

/** The query parameter a shared link carries its source in: `/?ref=share`. */
export const SHARE_REF_PARAM = 'ref';

/**
 * The only source tags counted (the allow-list), and where each comes from:
 * - `share`: the app's "Share Overcastly" (Club tab, About);
 * - `party`: the invite page (/join) opened from a Party QR code or link, on to the site;
 * - `invite`: the invite page opened from a club invite, on to the site.
 * An invite's own link (with the radio key in its fragment) never carries a tag.
 */
export const SHARE_REFS = ['share', 'party', 'invite'] as const;
export type ShareRef = (typeof SHARE_REFS)[number];

export const isShareRef = (value: unknown): value is ShareRef =>
  (SHARE_REFS as readonly unknown[]).includes(value);

/** The source tag of a page's query string (`?ref=share`), or none unless it is allow-listed. */
export function shareRefOf(search: string): ShareRef | undefined {
  const value = new URLSearchParams(search).get(SHARE_REF_PARAM);
  return isShareRef(value) ? value : undefined;
}

/**
 * `href` with a source tag in its query, before any fragment: `/download#beta` →
 * `/download?ref=invite#beta`. Any other query parameters stay; an earlier tag is replaced.
 */
export function withShareRef(href: string, ref: ShareRef): string {
  const hashAt = href.indexOf('#');
  const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt);
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const queryAt = beforeHash.indexOf('?');
  const path = queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = new URLSearchParams(queryAt < 0 ? '' : beforeHash.slice(queryAt + 1));
  query.set(SHARE_REF_PARAM, ref);
  return `${path}?${query.toString()}${hash}`;
}

/** The public site's home page on an environment's domain, tagged: `https://<domain>/?ref=share`. */
export const siteShareUrl = (env: keyof typeof WEB_DOMAINS, ref: ShareRef) =>
  withShareRef(`${webOrigin(env)}/`, ref);

/** What the app's share sheet says and sends (the rename note's share line, word for word). */
export const SHARE_APP = {
  /** The row on the Club tab (About) that opens the share sheet. */
  action: `Share ${APP_NAME}`,
  /** The row's muted line. */
  detail: 'Send a friend a link to the app, by text or any app on your phone.',
  /** The share sheet's title (Android shows it over the list of apps). */
  title: APP_NAME,
  /** The one line sent before the link. */
  message: `Hunting with no bars? ${APP_NAME} puts your whole club on a live map over Meshtastic radios, with no cell service. Free for hunters.`,
} as const;

/** The whole text the app shares: the line, then the tagged link on its own. */
export const shareAppText = (url: string) => `${SHARE_APP.message} ${url}`;

/**
 * What a club admin's "Share invite" sends with a club invite link (the web admin's invite
 * dialog, through the phone's or computer's own share sheet). The link itself is the invite's,
 * untouched and untagged: its radio key stays in the fragment, which no link preview reads.
 */
export const SHARE_INVITE = {
  action: 'Share invite',
  title: (clubName: string) => `Join ${clubName} on ${APP_NAME}`,
  text: (clubName: string) =>
    `You're invited to ${clubName} on ${APP_NAME}. Open this link on your phone to join. It sets up your radio, then works with no cell service.`,
} as const;
