// shareHarvest (harvest audit, origin/main 45b45ce): a share is a broadcast, so it counts as sent
// once it left the phone, acked or not; the club's copy is queued whatever the radio did; a try
// made again goes under the same HarvestShare message id.
import { RADIO_NOT_CONNECTED, type HarvestToShare } from '@huntclub/core';
import { CheckInMode, type DeliveryResult } from '@huntclub/mesh';
import { sentHandle } from '@huntclub/mesh/testing';

import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { harvestToShare } from '../form';
import { shareHarvest, type HarvestClub, type HarvestRadio } from '../HarvestRadio';
import { insertHarvest, listHarvests, type NewHarvest } from '../harvests';

const NOW = Date.UTC(2026, 10, 30, 12);
const deer: NewHarvest = {
  species: 'Deer',
  sex: 'male',
  pin: { lat: 40.79, lon: -77.86 },
  placeMode: CheckInMode.Stand,
  standMeshId: 7,
  sharedWith: 'none',
  harvestedAt: NOW,
};

/** How the radio takes a share: sent and how it settled, not written, or not connected. */
type Radio = { result?: DeliveryResult; written?: boolean; connected?: boolean };

/** A radio whose sharer records what it is asked to share; each new share gets the next id. */
function fakeRadio({ result = { status: 'sent' }, written = true, connected = true }: Radio = {}) {
  const shared: [HarvestToShare, number | undefined, unknown][] = [];
  let nextId = 100;
  const radio: HarvestRadio = {
    audience: 'club',
    channelOf: (target) => (target === 'club' ? 0 : 1),
    sharer: {
      share: (h, channel, choice) => {
        if (!connected) throw new Error(RADIO_NOT_CONNECTED);
        shared.push([h, channel, choice]);
        return { ...sentHandle(result, 1, written), messageId: h.messageId ?? nextId++ };
      },
      sharing: () => 'exact',
      whereOf: () => undefined,
      whereToKeep: () => undefined,
    },
  };
  return { radio, shared };
}

const fakeClub = () => ({ uploadHarvest: jest.fn(async () => true) }) satisfies HarvestClub;

async function savedDeer() {
  const db = await createMigratedTestDatabase();
  const id = await insertHarvest(db, deer, NOW);
  const saved = async () => (await listHarvests(db))[0]!;
  return { db, id, saved };
}

describe('shareHarvest', () => {
  it('marks the harvest shared once the radio sent it', async () => {
    const { db, id, saved } = await savedDeer();
    const { radio, shared } = fakeRadio();
    await expect(
      shareHarvest(radio, db, { ...deer, id }, 'party', { now: () => NOW }),
    ).resolves.toEqual({ overRadio: true, toClub: false });
    expect(shared).toEqual([[harvestToShare(deer), 1, {}]]);
    expect(await saved()).toMatchObject({ sharedWith: 'party', sharedAt: NOW });
  });

  it('passes Add exact spot on to the sharer for this one share', async () => {
    const { db, id } = await savedDeer();
    const { radio, shared } = fakeRadio();
    await shareHarvest(radio, db, { ...deer, id }, 'party', { addExactSpot: true });
    expect(shared[0]?.[2]).toEqual({ addExactSpot: true });
  });
});

describe('shareHarvest: a broadcast counts once it left the phone', () => {
  it('counts a broadcast that left the phone as sent, though no radio acked it (a lone hunter)', async () => {
    const { db, id, saved } = await savedDeer();
    const club = fakeClub();
    const { radio } = fakeRadio({ result: { status: 'timeout' } });
    await expect(shareHarvest(radio, db, { ...deer, id }, 'club', { club })).resolves.toEqual({
      overRadio: true,
      toClub: true,
    });
    expect((await saved()).sharedWith).toBe('club');
    expect(club.uploadHarvest).toHaveBeenCalledTimes(1);
  });

  it('leaves it private when it never left the phone, and still queues the club’s copy', async () => {
    const { db, id, saved } = await savedDeer();
    const club = fakeClub();
    const { radio } = fakeRadio({ written: false, result: { status: 'cancelled' } });
    await expect(shareHarvest(radio, db, { ...deer, id }, 'club', { club })).resolves.toEqual({
      overRadio: false,
      toClub: true,
    });
    expect((await saved()).sharedWith).toBe('none');
    expect(club.uploadHarvest).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      expect.anything(),
    );
  });

  it('with the radio not connected, says it did not go out (no throw) and queues the club’s copy', async () => {
    const { db, id, saved } = await savedDeer();
    const club = fakeClub();
    const { radio } = fakeRadio({ connected: false });
    await expect(shareHarvest(radio, db, { ...deer, id }, 'club', { club })).resolves.toEqual({
      overRadio: false,
      toClub: true,
    });
    expect(await saved()).toMatchObject({ sharedWith: 'none' });
    expect(await saved()).not.toHaveProperty('shareMessageId');
  });
});

describe('shareHarvest: a party share, and a try made again', () => {
  it('never queues a party share for the club', async () => {
    const { db, id } = await savedDeer();
    const club = fakeClub();
    await shareHarvest(fakeRadio({ written: false }).radio, db, { ...deer, id }, 'party', { club });
    expect(club.uploadHarvest).not.toHaveBeenCalled();
  });

  it('a try made again goes under the message id the first went out under', async () => {
    const { db, id, saved } = await savedDeer();
    const { radio, shared } = fakeRadio({ written: false });
    await shareHarvest(radio, db, { ...deer, id }, 'party');
    expect(await saved()).toMatchObject({ shareMessageId: 100, sharedWith: 'none' });

    await shareHarvest(radio, db, await saved(), 'party');
    expect(shared.map(([h]) => h.messageId)).toEqual([undefined, 100]);
    expect((await saved()).shareMessageId).toBe(100);
  });
});
