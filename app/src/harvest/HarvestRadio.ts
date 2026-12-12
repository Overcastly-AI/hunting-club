import type { HarvestShareChoice, HarvestSharer } from '@huntclub/core';
import { createContext } from 'react';

import type { ClubState } from '../club/ClubProvider';
import type { SqlDatabase } from '../db/types';
import type { Audience } from '../domain/audience';
import type { PlaceNames } from '../map/place';
import { harvestToShare } from './form';
import { markShared, type LocalHarvest } from './harvests';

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
};

export const HarvestRadioContext = createContext<HarvestRadio | null>(null);

/** The club state a share to the club also uploads through (null outside a club: free users). */
export type HarvestClub = Pick<ClubState, 'uploadHarvest'> | null;

/**
 * Sends the harvest and, once the radio has sent it, marks it shared. Returns whether it went out.
 * Under Zone only it sends the zone unless `addExactSpot` (the sheet's Add exact spot). A share
 * with the club also goes to the club API through `club` (ClubState.uploadHarvest: signed-in
 * members of a club whose plan is on only), saying of where it was what the radio said; a party
 * share never does.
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
): Promise<boolean> {
  const toShare = harvestToShare(harvest);
  const zoneOnly = radio.sharer.sharing(choice) === 'zone';
  const handle = radio.sharer.share(toShare, radio.channelOf(target), choice);
  const result = await handle.result;
  if (result.status !== 'sent' && result.status !== 'acked') return false;
  await markShared(db, harvest.id, target, now());
  if (target === 'club' && club) {
    await club.uploadHarvest(harvest, { zoneOnly, where: radio.sharer.whereOf(toShare) });
  }
  return true;
}
