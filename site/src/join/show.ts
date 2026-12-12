import { appJoinUrl, classifyJoinFragment, joinClubName } from '@huntclub/mesh/join-kind';
import { qrSvg } from '@huntclub/shared/qr';
import { withShareRef } from '@huntclub/shared/shareLinks';
import {
  JOIN_HEADINGS,
  JOIN_HOOKS,
  JOIN_QR_LABEL,
  JOIN_SHARE_REFS,
  joinClubHeading,
  type JoinState,
} from './states';

/** Which state a page URL's fragment puts the /join page in: no invite at all is invalid too. */
export function joinStateOf(hash: string): Exclude<JoinState, 'generic'> {
  return classifyJoinFragment(hash)?.kind ?? 'invalid';
}

/**
 * Shows the state for this invite, tags the links on to the site, points "Open in <app>" at the app link and
 * draws the QR code for a phone camera (main.ts runs it again whenever the fragment changes). Reads the URL only; never sends or logs it (the
 * fragment holds the radio channel key).
 */
export function showInvite(doc: Document, href: string): Exclude<JoinState, 'generic'> {
  const hashAt = href.indexOf('#');
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const state = joinStateOf(hash);
  for (const el of doc.querySelectorAll<HTMLElement>(`[${JOIN_HOOKS.state}]`)) {
    const shown = (el.getAttribute(JOIN_HOOKS.state) ?? '').split(' ').includes(state);
    if (el.hasAttribute(JOIN_HOOKS.hold)) el.toggleAttribute('inert', !shown);
    else el.hidden = !shown;
  }
  const clubName = state === 'club' ? joinClubName(hash) : null;
  for (const el of doc.querySelectorAll<HTMLElement>(`[${JOIN_HOOKS.heading}]`)) {
    // textContent, never innerHTML: the name comes from the link and is shown as plain text.
    el.textContent = clubName ? joinClubHeading(clubName) : JOIN_HEADINGS[state];
  }
  // The links on to the site say which kind of invite sent the visitor (a tag, never the invite).
  for (const link of doc.querySelectorAll<HTMLAnchorElement>(`[${JOIN_HOOKS.site}]`)) {
    link.setAttribute(
      'href',
      withShareRef(link.getAttribute('href') ?? '', JOIN_SHARE_REFS[state]),
    );
  }
  const app = appJoinUrl(hash);
  for (const link of doc.querySelectorAll<HTMLAnchorElement>(`[${JOIN_HOOKS.open}]`)) {
    if (app) link.href = app;
  }
  const qr = doc.querySelector<HTMLElement>(`[${JOIN_HOOKS.qr}]`);
  if (qr) qr.innerHTML = app ? qrSvg(href, { label: JOIN_QR_LABEL, size: 240 }) : '';
  return state;
}
