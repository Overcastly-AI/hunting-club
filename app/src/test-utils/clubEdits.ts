import { propertyLinePolygon } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { TEST_SQUARE } from '@huntclub/shared/testing';

import type { SentEdits } from '../club/editSend';
import { syncedClubPhone } from './clubFixture';
import { fakeClubApi, stand, zone } from './fakeClubApi';

/** The map edit tests' clock. */
export const EDIT_NOW = Date.parse('2026-12-02T12:00:00Z');
/** The sample property's line. */
export const LINE = SAMPLE_PROPERTY.boundary;
/** The club's first stand, as the club API lists it. */
export const CREEK = stand(1, 'Creek Stand');
/** The id the phone makes for a new place (newId). */
export const NEW_ID = '00000000-0000-4000-8000-00000000beef';
export const newId = () => NEW_ID;
/** The sample property's North 40 zone, as the club API lists it. */
export const NORTH = zone(101, SAMPLE_PROPERTY.zones.north);
/** A new zone's fields. */
export const PLOT = { name: 'Food Plot', boundary: propertyLinePolygon(TEST_SQUARE) };

/** An admin's phone that joined and synced CLUB_ID through `cloud` (the club's admin by default). */
export const adminPhone = (cloud = fakeClubApi({ admin: true })) =>
  syncedClubPhone(cloud, EDIT_NOW);

/** What sendQueuedEdits reports: nothing sent, changed or refused, but for `over`. */
export const sentEdits = (over: Partial<SentEdits> = {}): SentEdits => ({
  failed: 0,
  mapChanged: 0,
  harvests: 0,
  refused: 0,
  renumbered: [],
  changed: [],
  ...over,
});
