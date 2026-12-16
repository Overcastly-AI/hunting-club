/** Shared fixtures for harvest tests: a hunter checked in at Creek Stand with the real sharer. */
import { HarvestSharer, LocationPrivacy, type PartyService, type ZoneWhere } from '@huntclub/core';
import { CheckInMode, type AppMessage, type MeshClient } from '@huntclub/mesh';
import { sentHandle } from '@huntclub/mesh/testing';
import type { LocationPolicy } from '@huntclub/shared';
import type { ReactNode } from 'react';

import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { ClubEntitlementContext, type ClubEntitlement } from '../club/entitlement';
import type { Audience } from '../domain/audience';
import { HarvestRadioContext, type HarvestRadio } from '../harvest/HarvestRadio';
import { PartyRadioContext } from '../party/PartyRadio';
import { checkedInRadio } from './checkInFixtures';
import { FakeParty, PARTY_VIEW } from './partyFixtures';

export const HARVEST_PIN = { lat: 46.358, lon: -94.2 };
export const CREEK_STAND = 41;
/** The club's name for CREEK_STAND (the radio's names). */
export const CREEK_STAND_NAME = 'Creek Stand';
/** Where the phone puts Creek Stand (placeAt in the app): Creek Bottom on North Farm. */
export const CREEK_BOTTOM: ZoneWhere = { propertyId: 2, zoneId: 9 };

/** A club plan cached on the phone: on (paid through long after the test) or lapsed. */
export const clubPlan = (on: boolean): ClubEntitlement => ({
  clubId: 'club-1',
  clubName: 'Pine Ridge',
  featuresUntil: on ? Number.MAX_SAFE_INTEGER : 0,
});

export type HarvestSetup = ReturnType<typeof harvestSetup>;

/**
 * A radio client that records what it sends; with `failed` it sends nothing out, with
 * `disconnected` it has no radio linked yet (core's share throws).
 */
function recordingClient(sendStatus: 'sent' | 'failed' | 'disconnected') {
  const sent: AppMessage[] = [];
  const client = {
    myNodeNum: sendStatus === 'disconnected' ? 0 : 0x1234,
    sendAppMessage: (message: AppMessage) => {
      if (sendStatus === 'sent') sent.push(message);
      return sendStatus === 'sent'
        ? sentHandle({ status: 'sent' })
        : sentHandle(
            { status: 'failed', code: 0, reason: 'WRITE_FAILED', problem: 'radio' },
            1,
            false,
          );
    },
  } as unknown as MeshClient;
  return { client, sent };
}

/**
 * Checked in at Creek Stand (a club, or a free party), with the real sharer over a radio that
 * records sends (`sendStatus` 'failed' sends nothing out, 'disconnected' has no radio linked).
 * By default in a club whose plan is on, with a party; `party: false` has none, `plan: false` a
 * lapsed plan.
 */
export function harvestSetup({
  policy = 'exact',
  showExact = false,
  audience = 'club',
  party = true,
  plan = true,
  sendStatus = 'sent',
}: {
  policy?: LocationPolicy;
  showExact?: boolean;
  audience?: Audience;
  party?: boolean;
  plan?: boolean;
  sendStatus?: 'sent' | 'failed' | 'disconnected';
} = {}) {
  const privacy = new LocationPrivacy({ policy, showExact });
  const { client, sent } = recordingClient(sendStatus);
  const base = checkedInRadio(audience, {
    mode: CheckInMode.Stand,
    standId: CREEK_STAND,
    pin: HARVEST_PIN,
  });
  const checkInRadio: CheckInRadio = {
    ...base,
    sharing: {
      privacy,
      share: null,
      policyWaiting: false,
      current: base.checkIns.current,
      on: () => () => undefined,
    },
  };
  const harvestRadio: HarvestRadio = {
    sharer: new HarvestSharer(
      { client },
      { privacy, checkIns: base.checkIns, zoneOf: () => CREEK_BOTTOM },
    ),
    audience,
    channelOf: (target) => (target === 'club' ? 0 : 1),
    names: {
      stand: (id) => (id === CREEK_STAND ? CREEK_STAND_NAME : undefined),
      zone: (id) => (id === CREEK_BOTTOM.zoneId ? 'Creek Bottom' : undefined),
    },
  };
  const partyService = new FakeParty(party ? PARTY_VIEW : null);
  const entitlement = audience === 'club' ? clubPlan(plan) : null;
  return { privacy, sent, checkInRadio, harvestRadio, partyService, entitlement };
}

/** The radio, party and club plan a harvest screen reads, from `harvestSetup`. */
export function HarvestProviders({
  setup,
  children,
}: {
  setup: HarvestSetup;
  children: ReactNode;
}) {
  return (
    <ClubEntitlementContext.Provider value={setup.entitlement}>
      <PartyRadioContext.Provider value={setup.partyService as unknown as PartyService}>
        <CheckInRadioContext.Provider value={setup.checkInRadio}>
          <HarvestRadioContext.Provider value={setup.harvestRadio}>
            {children}
          </HarvestRadioContext.Provider>
        </CheckInRadioContext.Provider>
      </PartyRadioContext.Provider>
    </ClubEntitlementContext.Provider>
  );
}
