// Leaving a party when the radio cannot take the change at once (not linked, or it refuses the
// settings): the phone has left, and the radio moves off the party's channels at the next connect.

import { collect, tick } from '@huntclub/mesh/testing';
import { PartyFullError } from '../party';
import { PartyService } from '../partyService';
import { SOLO_CHANNEL_NAME } from '../partyTypes';
import { settle } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { fourHunters } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

type Hunter = Awaited<ReturnType<typeof fourHunters>>['hunters'][number];

/** Alice's party with Bob in it; Bob's radio holds its key. */
async function bobInAlicesParty() {
  const { hunters } = await fourHunters();
  const [a, b] = hunters as [Hunter, Hunter];
  await settle(a.party.create());
  await settle(b.party.join(a.party.qrLink()!));
  return { a, b, partyKey: b.radio.channels[0]!.settings!.psk };
}

/** The radio is back (a reconnect) and the radio setup puts the profile on, as at every connect. */
async function connectAgain(h: Hunter, party: PartyService = h.party) {
  h.radio.restoreLink();
  await tick(5_000);
  expect(h.client.isReady).toBe(true);
  expect(party.radioMatchesProfile()).toBe(false);
  await settle(party.applyProfile());
}

/** On a private channel of its own that shares no positions, and nothing saved or pending. */
async function expectSolo(h: Hunter, partyKey: Uint8Array, party: PartyService = h.party) {
  const primary = h.radio.channels[0]!.settings!;
  expect(primary.psk).not.toEqual(partyKey);
  expect(primary.name).toBe(SOLO_CHANNEL_NAME);
  expect(primary.moduleSettings?.positionPrecision ?? 0).toBe(0);
  expect(party.leavePending).toBe(false);
  expect(await h.store.load()).toBeNull();
  expect(party.radioMatchesProfile()).toBe(true);
}

describe('leaving with the radio away', () => {
  it('leaves on the phone while unlinked; the radio moves off the party at the next connect', async () => {
    const { a, b, partyKey } = await bobInAlicesParty();
    const left = collect(b.party, 'left');
    b.radio.dropLink();
    await tick(1_000);

    await expect(settle(b.party.leave())).resolves.toBeUndefined();
    expect(left).toEqual([{ id: a.party.current!.id, refused: false }]);
    expect(b.party.current).toBeNull();
    expect(b.party.leavePending).toBe(true);
    expect(await b.store.load()).toMatchObject({ id: a.party.current!.id, leaving: true });
    expect(b.radio.channels[0]!.settings!.psk).toEqual(partyKey);

    await connectAgain(b);
    await expectSolo(b, partyKey);
    // The party no longer reaches Bob.
    const atBob = collect(b.client, 'text');
    a.client.sendText('still here?');
    await tick(1_000);
    expect(atBob).toEqual([]);
  });
});

describe('leaving with the radio away', () => {
  it('a radio that refuses the change is repaired at the next connect, also after a restart', async () => {
    const { b, partyKey } = await bobInAlicesParty();
    b.radio.queueStatusRes = 1;
    await settle(b.party.leave());
    expect(b.party.current).toBeNull();
    expect(b.party.leavePending).toBe(true);
    expect(b.radio.channels[0]!.settings!.psk).toEqual(partyKey);

    // The app is closed and opened again: the left party is never current, and is still pending.
    b.party.dispose();
    const restarted = new PartyService(b.ctx, { store: b.store });
    await expect(restarted.restore()).resolves.toBeNull();
    expect(restarted.leavePending).toBe(true);
    expect(restarted.qrLink()).toBeNull();
    b.radio.queueStatusRes = 0;
    b.radio.dropLink();
    await tick(1_000);
    await connectAgain(b, restarted);
    await expectSolo(b, partyKey, restarted);
  });

  it('a new party before the connect replaces the left one, and the radio takes the new one', async () => {
    const { a, b, partyKey } = await bobInAlicesParty();
    b.radio.queueStatusRes = 1;
    await settle(b.party.leave());
    b.radio.queueStatusRes = 0;
    const started = await settle(b.party.create());
    expect(b.party.leavePending).toBe(false);
    expect(await b.store.load()).toMatchObject({ id: started.id });
    expect(b.radio.channels[0]!.settings!.psk).not.toEqual(partyKey);
    await settle(b.party.applyProfile());
    expect(b.party.current?.id).toBe(started.id);
    expect(a.party.current!.id).not.toBe(started.id);
  });
});

describe('leaving with the radio away', () => {
  it('a join refused as full while the link dropped is not kept; the radio moves off at connect', async () => {
    const { hunters } = await fourHunters();
    const [a, b, c, d] = hunters as [Hunter, Hunter, Hunter, Hunter];
    await settle(a.party.create());
    const oldQr = a.party.qrLink()!; // taken before the party filled up
    await settle(b.party.join(oldQr));
    await settle(c.party.join(oldQr));
    const joining = d.party.join(oldQr);
    // Dave's radio hears the others answer, then drops before discovery ends.
    for (let t = 0; t < 10_000 || !d.party.current; t += 1_000) await tick(1_000);
    expect(d.party.current.size + d.party.current.refused.length).toBe(4);
    const partyKey = d.radio.channels[0]!.settings!.psk;
    d.radio.dropLink();

    await expect(settle(joining)).rejects.toThrow(PartyFullError);
    expect(d.party.current).toBeNull();
    expect(d.party.leavePending).toBe(true);
    expect(d.radio.channels[0]!.settings!.psk).toEqual(partyKey);

    await connectAgain(d);
    await expectSolo(d, partyKey);
  });
});
