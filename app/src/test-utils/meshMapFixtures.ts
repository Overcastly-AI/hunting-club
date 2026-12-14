import { MINUTE_MS, type MemberCheckIn } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import type { MapNode, MeshSnapshot } from '../map/meshMapData';
import { NOW, nodeDb } from './mapFixtures';
import { DALE, ME } from './safetyRadioFakes';

/** Every change drawn at once: these tests are about what is drawn, not when (the pacing tests ask for their own). */
export const UNPACED = { intervalMs: 0 };

/** Sam's node (ME and DALE: safetyRadioFakes). */
export const SAM = 0x3000;
/** A radio time (seconds) `s` seconds before NOW. */
export const secondsAgo = (s: number) => Math.floor((NOW - s * 1000) / 1000);

/** A radio in the node DB: its names, and where it was `ageS` seconds ago (if it sent a position). */
export const mapNode = (
  num: number,
  name: string,
  short: string,
  lat?: number,
  lon?: number,
  ageS = 30,
): MapNode => ({
  num,
  lastHeard: secondsAgo(ageS),
  user: { longName: name, shortName: short },
  position:
    lat === undefined
      ? undefined
      : { latitudeI: lat * 1e7, longitudeI: lon! * 1e7, time: secondsAgo(ageS) },
});

/** A check-in on the board, made half an hour ago. */
export const memberCheckIn = (
  n: number,
  mode: CheckInMode,
  extra: Partial<MemberCheckIn> = {},
): MemberCheckIn => ({
  node: n,
  mode,
  checkInId: n,
  since: NOW - 30 * MINUTE_MS,
  ...extra,
});

/** The mesh as the map reads it: us, Dale (at stand 7) and Sam, the radio connected. */
export const meshSnapshot = (over: Partial<MeshSnapshot> = {}): MeshSnapshot => ({
  myNodeNum: ME,
  radioConnected: true,
  nodes: nodeDb([
    mapNode(ME, 'Me', 'ME', 40.7, -77.8),
    mapNode(DALE, 'Dale', 'DM', 40.79, -77.86, 90),
    mapNode(SAM, 'Sam', 'SK', 40.8, -77.85),
  ]),
  checkIns: [memberCheckIn(DALE, CheckInMode.Stand, { standId: 7 })],
  ...over,
});
