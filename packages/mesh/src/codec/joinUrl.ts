/**
 * Our `huntclub://join?cs=<base64url(ChannelSet)>&party=<id>` (or `club=` + `invite=`) deep
 * link, or its web form, which wraps the same ChannelSet as the stock Meshtastic channel URL
 * (channelUrl.ts). A Zone only club invite carries it as `zcs=`, which builds from before Zone
 * only refuse.
 *
 * Channel keys are secrets: never log a join link.
 */
import {
  httpsOrigin,
  JOIN_PATH,
  LocationPolicySchema,
  WEB_DOMAINS,
  type LocationPolicy,
  base64UrlEncode,
} from '@huntclub/shared';
import {
  assertHuntChannel,
  type ChannelSet,
  decodeChannelSetParam,
  encodeChannelSet,
} from './channelUrl';
import { ChannelUrlError } from './channelUrlError';
import {
  cleanClubName,
  JOIN_PARAMS,
  JOIN_URL_PREFIX,
  joinChannelData,
  type JoinKind,
  joinKindOf,
  parseJoinParams,
} from './joinKind';

/** What a Hunt Club join QR code carries besides the channels. */
export type JoinTarget =
  | { kind: Extract<JoinKind, 'party'>; partyId: string }
  | {
      kind: Extract<JoinKind, 'club'>;
      clubId: string;
      inviteToken: string;
      /** Shown on the invite page ("Join Oak Ridge"). Optional: older links have none. */
      clubName?: string;
      /**
       * The club's location policy when the code was made. Optional: older links have none.
       * Zone only puts the channel set under `zcs`, which older builds cannot join with.
       */
      policy?: LocationPolicy;
    };

export interface JoinLink {
  channelSet: ChannelSet;
  target: JoinTarget;
}

/**
 * Hosts that serve the web join page (and, later, the iOS/Android universal
 * link) at JOIN_WEB_PATH, from WEB_DOMAINS in @huntclub/shared (the single
 * source). First entry is the default for new links.
 * TODO(backlog): the production host is not decided yet. Add it to
 * WEB_DOMAINS (as the first entry) once chosen; until then QR codes default
 * to the app form, and the web form only works on the dev domain.
 */
export const JOIN_WEB_HOSTS: readonly string[] = Object.values(WEB_DOMAINS);
export const JOIN_WEB_PATH = JOIN_PATH;

/**
 * - `app`: `huntclub://join?cs=…&party=…` (opens the app directly).
 * - `web`: `https://<host>/join#cs=…&party=…` (works in any camera app; the
 *   web page hands over to the app or the store). The parameters go in the
 *   URL fragment, which browsers never send to the server, so the channel
 *   key stays out of server and CDN logs.
 */
export type JoinLinkForm = 'app' | 'web';

/**
 * Builds the join link a QR code carries. The single builder for the app
 * and the web admin. The link contains the channel key: never log it.
 */
export function encodeJoinUrl(
  link: JoinLink,
  opts: { form?: JoinLinkForm; host?: string } = {},
): string {
  // Zone only: the channels go under `zcs`, so a build from before Zone only (which ignores
  // `policy`) refuses the code instead of sharing exact positions. Other links are unchanged.
  const zoneOnly = link.target.kind === 'club' && link.target.policy === 'zone';
  const params: [string, string][] = [
    [
      zoneOnly ? JOIN_PARAMS.zoneChannelSet : JOIN_PARAMS.channelSet,
      base64UrlEncode(encodeChannelSet(link.channelSet)),
    ],
  ];
  if (link.target.kind === 'party') {
    if (!link.target.partyId) throw new ChannelUrlError('Party id is required');
    params.push([JOIN_PARAMS.party, link.target.partyId]);
  } else {
    if (!link.target.clubId || !link.target.inviteToken)
      throw new ChannelUrlError('Club id and invite are required');
    params.push(
      [JOIN_PARAMS.club, link.target.clubId],
      [JOIN_PARAMS.invite, link.target.inviteToken],
    );
    if (link.target.clubName !== undefined) {
      const name = cleanClubName(link.target.clubName);
      if (!name) throw new ChannelUrlError('Club name is empty or too long');
      params.push([JOIN_PARAMS.clubName, name]);
    }
    if (link.target.policy !== undefined && !zoneOnly)
      params.push([JOIN_PARAMS.policy, link.target.policy]);
  }
  const encoded = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  if ((opts.form ?? 'app') === 'app') return `${JOIN_URL_PREFIX}?${encoded}`;
  const host = (opts.host ?? JOIN_WEB_HOSTS[0]!).toLowerCase();
  if (!JOIN_WEB_HOSTS.includes(host)) throw new ChannelUrlError('Unknown join link host');
  return `${httpsOrigin(host)}${JOIN_WEB_PATH}#${encoded}`;
}

/**
 * Parses a join link in either form (app scheme or https web link), with
 * the parameters in the query or the fragment. The single parser for the
 * app, the web page and tests.
 */
export function decodeJoinUrl(url: string): JoinLink {
  const trimmed = url.trim();
  const hashAt = trimmed.indexOf('#');
  const beforeHash = hashAt < 0 ? trimmed : trimmed.slice(0, hashAt);
  const fragment = hashAt < 0 ? '' : trimmed.slice(hashAt + 1);
  const q = beforeHash.indexOf('?');
  const base = (q < 0 ? beforeHash : beforeHash.slice(0, q)).replace(/\/+$/, '');
  const query = q < 0 ? '' : beforeHash.slice(q + 1);
  if (!isJoinBase(base)) throw new ChannelUrlError('Not a Hunt Club join link');

  const params = parseJoinParams(query);
  for (const [k, v] of parseJoinParams(fragment)) params.set(k, v);
  const data = joinChannelData(params);
  if (!data) throw new ChannelUrlError('Join link has no channel data');
  const channelSet = decodeChannelSetParam(data.channelSet);
  channelSet.settings.forEach(assertHuntChannel);
  const kind = joinKindOf(params);
  if (kind === 'party')
    return { channelSet, target: { kind, partyId: params.get(JOIN_PARAMS.party)! } };
  if (kind === 'club') {
    const clubName = cleanClubName(params.get(JOIN_PARAMS.clubName));
    // `zcs` means Zone only. An unknown policy (a newer app's) is left out: the club sync or
    // the mesh brings it.
    const policy: LocationPolicy | undefined = data.zoneOnly
      ? 'zone'
      : LocationPolicySchema.safeParse(params.get(JOIN_PARAMS.policy)).data;
    const target = {
      kind,
      clubId: params.get(JOIN_PARAMS.club)!,
      inviteToken: params.get(JOIN_PARAMS.invite)!,
      ...(clubName ? { clubName } : {}),
      ...(policy ? { policy } : {}),
    };
    return { channelSet, target };
  }
  throw new ChannelUrlError('Join link has no party or club');
}

function isJoinBase(base: string): boolean {
  const lower = base.toLowerCase();
  if (lower === JOIN_URL_PREFIX) return true;
  const m = /^https:\/\/([^/:?#]+)(\/.*)?$/.exec(lower);
  return !!m && JOIN_WEB_HOSTS.includes(m[1]!) && (m[2] ?? '') === JOIN_WEB_PATH;
}
