/**
 * Club secrets in the phone's keystore (never in SQLite, never logged): each club's Club QR code
 * link, the radio keys the club API gives a club admin, and a scanned code for a club already
 * here under another key, held until the club confirms it (clubKeyChanges).
 */
import {
  type ChannelSet,
  ChannelUrlError,
  clubChannelSet,
  decodeJoinUrl,
  type JoinLink,
  sameChannelSet,
} from '@huntclub/mesh';
import { MemberJoinSchema, takeTurns, type TakeTurns } from '@huntclub/shared';
import { z } from 'zod';

import { SECURE_KEYS, type SecureKey, type SecureStorage } from '../storage/secure';

/** Club id to a secret, kept as one JSON entry in the keystore. Never log the values. */
type ClubSecrets = Record<string, string>;

async function loadClubSecrets(
  secrets: Pick<SecureStorage, 'get'>,
  key: SecureKey,
): Promise<ClubSecrets> {
  const saved = await secrets.get(key);
  return saved ? (JSON.parse(saved) as ClubSecrets) : {};
}

async function saveClubSecrets(
  secrets: Pick<SecureStorage, 'set' | 'delete'>,
  key: SecureKey,
  values: ClubSecrets,
): Promise<void> {
  if (Object.keys(values).length === 0) await secrets.delete(key);
  else await secrets.set(key, JSON.stringify(values));
}

/** Each keystore entry of club secrets changes one update at a time (updateClubSecrets). */
const clubSecretsTurns = new Map<SecureKey, TakeTurns>();

/**
 * Changes one keystore entry of club secrets: reads it with `load`, applies `change`, writes it
 * back. Updates of the same entry take turns, so one never writes back values it read before
 * another's change (two Club QR scans at once both stay; a scan while a sync waits on the network
 * keeps its admin-key removal). `change` runs while the entry is held: never wait on the network
 * in it, nor update the same entry (it would wait for itself).
 */
async function updateClubSecrets(
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  key: SecureKey,
  load: (secrets: Pick<SecureStorage, 'get'>) => Promise<ClubSecrets>,
  change: (values: ClubSecrets) => void,
): Promise<void> {
  let inTurn = clubSecretsTurns.get(key);
  if (!inTurn) clubSecretsTurns.set(key, (inTurn = takeTurns()));
  await inTurn(async () => {
    const values = await load(secrets);
    change(values);
    await saveClubSecrets(secrets, key, values);
  });
}

/** Club id to radio key (base64, as the club API sends it). Keystore only; never log it. */
export type AdminClubKeys = ClubSecrets;

/** The radio keys the club API gave this phone's account as a club admin (sync.ts). */
export const loadAdminClubKeys = (secrets: Pick<SecureStorage, 'get'>): Promise<AdminClubKeys> =>
  loadClubSecrets(secrets, SECURE_KEYS.clubAdminKeys);

/**
 * Changes the saved admin club keys (sync.ts, and a Club QR scan that replaces one). Every writer
 * of them goes through here (updateClubSecrets). `change` must not wait on the network.
 */
export const updateAdminClubKeys = (
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  change: (keys: AdminClubKeys) => void,
): Promise<void> =>
  updateClubSecrets(secrets, SECURE_KEYS.clubAdminKeys, loadAdminClubKeys, change);

/**
 * The Club QR code link of a club's channels, decoded; undefined for anything else, a link this
 * build no longer reads among them (never on the radio).
 */
function clubLinkOf(link: string): { clubId: string; channelSet: ChannelSet } | undefined {
  let parsed: JoinLink;
  try {
    parsed = decodeJoinUrl(link);
  } catch (error) {
    if (error instanceof ChannelUrlError) return undefined;
    throw error;
  }
  return parsed.target.kind === 'club'
    ? { clubId: parsed.target.clubId, channelSet: parsed.channelSet }
    : undefined;
}

/**
 * Club id to the Club QR code link scanned for it (each holds that club's channel key). A link
 * saved before links were kept per club (the last one scanned) counts for its own club.
 */
export async function loadClubJoinLinks(secrets: Pick<SecureStorage, 'get'>): Promise<ClubSecrets> {
  const [links, legacy] = await Promise.all([
    loadClubSecrets(secrets, SECURE_KEYS.clubJoinLinks),
    secrets.get(SECURE_KEYS.legacyClubJoinLink),
  ]);
  const legacyClub = legacy ? clubLinkOf(legacy) : undefined;
  if (legacy && legacyClub && !(legacyClub.clubId in links)) links[legacyClub.clubId] = legacy;
  return links;
}

/**
 * Saves a club's Club QR code link next to the other clubs' (joining one club never drops
 * another's channels), and moves an older single link in with them. Only for a club with no
 * channels here yet, or the same ones (isClubKeyChange): a code with another key is held until
 * the club confirms it (holdClubKeyChange). A scan never deletes a saved admin key.
 */
export async function saveClubJoinLink(
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  clubId: string,
  link: string,
): Promise<void> {
  // The older single link is moved in with the others (loadClubJoinLinks) before it goes.
  await updateClubSecrets(secrets, SECURE_KEYS.clubJoinLinks, loadClubJoinLinks, (links) => {
    links[clubId] = link;
  });
  await secrets.delete(SECURE_KEYS.legacyClubJoinLink);
}

/**
 * True when the link is for a club already on this phone under other channels: anyone who has a
 * club's id could print a code that moves its members onto their own key, so such a code is
 * confirmed by the hunter and held until the club redeems its invite (holdClubKeyChange).
 */
export async function isClubKeyChange(
  secrets: Pick<SecureStorage, 'get'>,
  link: JoinLink,
): Promise<boolean> {
  if (link.target.kind !== 'club') return false;
  const { clubId } = link.target;
  const saved = (await savedClubChannels(secrets)).find((club) => club.clubId === clubId);
  return saved !== undefined && !sameChannelSet(saved.channelSet, link.channelSet);
}

/** A Club QR code waiting for its club to confirm it: the link and the roster name it came with. */
const ClubKeyChangeSchema = MemberJoinSchema.extend({ link: z.string().min(1) });
export type ClubKeyChange = z.infer<typeof ClubKeyChangeSchema>;

/** A held code as saved; anything unreadable is never redeemed. */
function keyChangeOf(saved: string): ClubKeyChange | undefined {
  try {
    return ClubKeyChangeSchema.safeParse(JSON.parse(saved)).data;
  } catch {
    return undefined; // not JSON: written by nothing this app ships
  }
}

const loadHeldKeyChanges = (secrets: Pick<SecureStorage, 'get'>) =>
  loadClubSecrets(secrets, SECURE_KEYS.clubKeyChanges);

/** Club id to the code held for it (isClubKeyChange). Holds the key: never log it. */
export async function loadClubKeyChanges(
  secrets: Pick<SecureStorage, 'get'>,
): Promise<Record<string, ClubKeyChange>> {
  const held = await loadHeldKeyChanges(secrets);
  return Object.fromEntries(
    Object.entries(held).flatMap(([clubId, saved]) => {
      const change = keyChangeOf(saved);
      return change ? [[clubId, change]] : [];
    }),
  );
}

/** Holds a code for a club already here under another key; the radio keeps the saved one. */
export const holdClubKeyChange = (
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  clubId: string,
  change: ClubKeyChange,
): Promise<void> =>
  updateClubSecrets(secrets, SECURE_KEYS.clubKeyChanges, loadHeldKeyChanges, (held) => {
    held[clubId] = JSON.stringify(change);
  });

/** Forgets the codes held for these clubs (refused, or the club ended here). */
export const dropClubKeyChanges = (
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  clubIds: readonly string[],
): Promise<void> =>
  updateClubSecrets(secrets, SECURE_KEYS.clubKeyChanges, loadHeldKeyChanges, (held) => {
    for (const clubId of clubIds) delete held[clubId];
  });

/**
 * The club redeemed the invite of the code held for it: the code becomes the club's link, in
 * place of its saved admin key (after a Reset club key, an account no longer an admin follows the
 * new code; a real admin's sync then brings the club API's key back, syncAdminClubKeys).
 */
export async function applyClubKeyChange(
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  clubId: string,
  change: ClubKeyChange,
): Promise<void> {
  await saveClubJoinLink(secrets, clubId, change.link);
  await updateAdminClubKeys(secrets, (keys) => {
    delete keys[clubId];
  });
  await dropClubKeyChanges(secrets, [clubId]);
}

/**
 * Every club's channels saved on this phone: an admin's key from the club API (fresh from the
 * last sync, so a reset key is followed), else that club's own Club QR link.
 */
export async function savedClubChannels(
  secrets: Pick<SecureStorage, 'get'>,
): Promise<{ clubId: string; channelSet: ChannelSet }[]> {
  const [links, adminKeys] = await Promise.all([
    loadClubJoinLinks(secrets),
    loadAdminClubKeys(secrets),
  ]);
  const saved = Object.entries(adminKeys).map(([clubId, key]) => ({
    clubId,
    channelSet: clubChannelSet(key),
  }));
  for (const [clubId, link] of Object.entries(links)) {
    const club = clubLinkOf(link);
    if (club?.clubId === clubId && !(clubId in adminKeys)) saved.push(club);
  }
  return saved;
}
