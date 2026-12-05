/** Shared fixtures for party tests: a party already saved on the phone, and its members' radios. */
import { MemoryPartyStore, type StoredParty } from '@huntclub/core';
import { savedParty } from '@huntclub/core/testing';
import { generatePartyChannelSet } from '@huntclub/mesh';
import { FakeRadio, seededRandom } from '@huntclub/mesh/testing';
import { screen } from '@testing-library/react-native';
import { useContext, type ReactElement } from 'react';
import { Text } from 'react-native';

import { PartyRadioContext } from '../party/PartyRadio';
import type { RadioServicesOptions } from '../radio/RadioServices';
import { REMEMBERED_RADIO } from './radioFixtures';
import { renderWithRadio } from './renderWithRadio';

type RadioFixture = { nodeNum: number; longName: string; shortName: string };

/** A party this phone started, with `members` (other radios) heard at `heardAt`. */
export function partyOf(members: readonly RadioFixture[], heardAt = Date.now()): StoredParty {
  return savedParty(generatePartyChannelSet({ random: seededRandom(5) }), {
    members: members.map(({ nodeNum }) => ({
      node: nodeNum,
      firstHeard: heardAt,
      lastHeard: heardAt,
    })),
  });
}

/** Radio services for a phone already in a party with `members` (party discovery doesn't wait). */
export function inParty(
  members: readonly RadioFixture[] = [],
): Partial<RadioServicesOptions> & { partyStore: MemoryPartyStore } {
  return { partyStore: new MemoryPartyStore(partyOf(members)), partyConfig: { discoveryMs: 0 } };
}

/** Our radio has heard of these radios (their names come in its node list). */
export function radioKnows(radio: FakeRadio, ...others: readonly RadioFixture[]): FakeRadio {
  for (const other of others) radio.knownNodes.set(other.nodeNum, new FakeRadio(other).user);
  return radio;
}

const LINK_UP = 'party service up';
/** Says when the radio link (and so the party service) is up. */
function LinkUp() {
  return useContext(PartyRadioContext) ? <Text>{LINK_UP}</Text> : null;
}

/**
 * Renders party UI on a phone whose radio is paired (or not, with `radio: false`), and waits
 * for the party service. `services` defaults to no party, with discovery that doesn't wait.
 */
export async function renderParty(
  ui: ReactElement,
  opts: { radio?: FakeRadio | false; services?: Partial<RadioServicesOptions> } = {},
) {
  const paired = opts.radio !== false;
  const rendered = await renderWithRadio(
    <>
      <LinkUp />
      {ui}
    </>,
    {
      ...(paired ? { remembered: REMEMBERED_RADIO } : {}),
      ...(opts.radio ? { radio: opts.radio } : {}),
      services: opts.services ?? { partyConfig: { discoveryMs: 0 } },
    },
  );
  if (paired) await screen.findByText(LINK_UP);
  return rendered;
}
