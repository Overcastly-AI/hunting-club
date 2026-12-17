import {
  RADIO_NOT_CONNECTED,
  type HarvestShareChoice,
  type HarvestShareHandle,
  type HarvestSharer,
  type HarvestToShare,
} from '@huntclub/core';
import type { LatLon } from '@huntclub/mesh';
import { createContext } from 'react';

import type { ClubZone } from '../checkin/placement';
import type { ClubState } from '../club/ClubProvider';
import type { SqlDatabase } from '../db/types';
import type { Audience } from '../domain/audience';
import type { PlaceNames } from '../map/place';
import { harvestToShare } from './form';
import { keepShareMessageId, markShared, type LocalHarvest } from './harvests';

/**
 * What sharing a harvest needs from the radio. RadioProvider provides it;
 * logging works without it (harvests are private and saved on the phone).
 */
export type HarvestRadio = {
  sharer: Pick<HarvestSharer, 'share' | 'sharing' | 'whereOf' | 'whereToKeep'>;
  audience: Audience;
  /** Radio channel index for the party or club. */
  channelOf: (target: Audience) => number;
  /** Zone and property names, for what a zone-only share says ("Your club sees: Zone 3"). */
  names?: PlaceNames;
  /** The freshest local fix, the one a zone-only check-in's zone comes from (none: no fix). */
  here?: () => LatLon | undefined;
  /** The club's zones cached on this phone (none for a free party): which one a fix is in. */
  zones?: () => readonly ClubZone[];
};

export const HarvestRadioContext = createContext<HarvestRadio | null>(null);

/** The club state a share to the club also uploads through (null outside a club: free users). */
export type HarvestClub = Pick<ClubState, 'uploadHarvest'> | null;

/** Where a share went: over the radio, and to the club API's queue (club shares only). */
export type ShareOutcome = { overRadio: boolean; toClub: boolean };

/** Said when the radio did not send a club share that still goes to the club online. */
export const CLUB_GETS_IT_ONLINE =
  'The radio didn’t send it; your club gets it when you have signal.';

/**
 * Sends the harvest and, once it has left the phone, marks it shared. Under Zone only it sends the
 * zone unless `addExactSpot` (the sheet's Add exact spot). A share with the club also goes to the
 * club API through `club` (ClubState.uploadHarvest: signed-in members of a club whose plan is on
 * only) whatever the radio does, even with the radio away, saying of where it was what the radio
 * said; a party share never does.
 */
export async function shareHarvest(
  radio: HarvestRadio,
  db: SqlDatabase,
  harvest: LocalHarvest,
  target: Audience,
  {
    now = Date.now,
    club = null,
    ...choice
  }: HarvestShareChoice & { now?: () => number; club?: HarvestClub } = {},
): Promise<ShareOutcome> {
  const toShare = harvestToShare(harvest);
  const zoneOnly = radio.sharer.sharing(choice) === 'zone';
  const handle = startShare(radio, toShare, target, choice);
  // Kept before anything is awaited: a try made later goes under the same id.
  if (handle && toShare.messageId === undefined) {
    await keepShareMessageId(db, harvest.id, handle.messageId);
  }
  // A lone hunter's broadcast reaches no one, yet the club still gets it once there is signal.
  const toClub =
    target === 'club' && club
      ? await club.uploadHarvest(harvest, { zoneOnly, where: radio.sharer.whereOf(toShare) })
      : false;
  // A share is a broadcast on the party's or club's channel: once the radio has it, it went out,
  // whether or not another radio relayed it (a lone hunter's never is).
  const overRadio = handle ? await handle.written : false;
  if (overRadio) await markShared(db, harvest.id, target, now());
  return { overRadio, toClub };
}

/**
 * Hands the HarvestShare to the radio link (under the harvest's message id if it was tried
 * before). Null when the radio is not connected: nothing went out, so Share can try again.
 */
function startShare(
  radio: HarvestRadio,
  toShare: HarvestToShare,
  target: Audience,
  choice: HarvestShareChoice,
): HarvestShareHandle | null {
  try {
    return radio.sharer.share(toShare, radio.channelOf(target), choice);
  } catch (error) {
    if (error instanceof Error && error.message === RADIO_NOT_CONNECTED) return null;
    throw error;
  }
}
