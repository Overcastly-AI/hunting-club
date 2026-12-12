/**
 * Club secrets in the phone's keystore (never in SQLite, never logged): each club's Club QR code
 * link, and the radio keys the club API gives a club admin.
 */
import { type ChannelSet, clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import { takeTurns, type TakeTurns } from '@huntclub/shared';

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

/** The Club QR code link of a club's channels, decoded; undefined for anything else. */
function clubLinkOf(link: string): { clubId: string; channelSet: ChannelSet } | undefined {
  const parsed = decodeJoinUrl(link);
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
 * another's channels), and moves an older single link in with them.
 *
 * The scanned link is that club's newest key on this phone, so it replaces the club's saved
 * admin key (which would otherwise win in savedClubChannels): after a Reset club key, an account
 * no longer an admin (whose saved key no sync refreshes or deletes) or an admin scanning before
 * their next sync gets back on the club radio from the new code. The club never goes without
 * channels (the link takes the key's place), and an admin's next sync brings the club API's key.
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
  await updateAdminClubKeys(secrets, (keys) => {
    delete keys[clubId];
  });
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
