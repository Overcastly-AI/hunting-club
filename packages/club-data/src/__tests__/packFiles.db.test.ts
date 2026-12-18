// Map pack files go with their pack, property or club (packFiles.ts): only that one's files,
// only by an admin (or the service, for a club), and nothing to delete is no error.
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { clubMapPacksPrefix, mapPackFilesPrefix, mapPackKey } from '@huntclub/shared';
import { SERVICE } from '../index';
import { World, box, expectCode } from '../testing/world';

let w: World;
const oak = () => w.club('Oak Ridge');
const pine = () => w.club('Pine Hollow');
/** The public sample pack and a file of no pack: never anything of a club's. */
const SAMPLE = mapPackKey('sample', 'sample-1');
const OTHER = 'index.html';

const stored = () => [...w.packFiles.keys].sort();
const filesOf = (clubId: string, packId: string) =>
  stored().filter((k) => k.startsWith(mapPackFilesPrefix(clubId, packId)));
const deleted = () => w.packFiles.deletes.flat();
const addProperty = (name: string, west: number, south: number) =>
  w.data.createProperty(SERVICE, oak(), { name, boundary: box(west, south) });

/** Oak Ridge gets a second property, Lease, with two ready packs; Home Farm and Pine Lease one. */
async function packsEverywhere() {
  const lease = await addProperty('Lease', -89, 41);
  const leasePacks = [
    await w.readyPack('Oak Ridge', lease.id),
    await w.readyPack('Oak Ridge', lease.id),
  ];
  const homePack = await w.readyPack('Oak Ridge', w.property('Home Farm'));
  const pinePack = await w.readyPack('Pine Hollow', w.property('Pine Lease'));
  w.packFiles.keys.add(SAMPLE).add(OTHER);
  return { lease, leasePacks, homePack, pinePack };
}

beforeEach(async () => {
  w = await World.seedTwoClubs();
});
afterEach(() => w.destroy());

/** A building pack of a new property, as the API starts one. */
async function building() {
  const lease = await addProperty('Lease', -89, 41);
  const pack = await w.data.startMapPackBuild(w.as('ada'), oak(), {
    propertyId: lease.id,
    bounds: [-89, 41, -88.99, 41.01],
    minZoom: 12,
    maxZoom: 12,
    source: 'usgs-topo',
  });
  return { lease, pack };
}

const settle = (packId: string) =>
  w.data.finishMapPack(SERVICE, oak(), packId, {
    ready: { sizeBytes: 1, builtAt: w.clock.inDays(0) },
  });

describe('deleting a property', () => {
  it("removes its packs' files and no other property's, club's or the sample's", async () => {
    const { lease, leasePacks, homePack, pinePack } = await packsEverywhere();
    const kept = [...filesOf(oak(), homePack.id), ...filesOf(pine(), pinePack.id), SAMPLE, OTHER];
    const leaseFiles = leasePacks.flatMap((p) => filesOf(oak(), p.id));
    // Each pack has its archive and its extracts beside it.
    expect(filesOf(oak(), leasePacks[0]!.id).length).toBeGreaterThan(1);

    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);

    expect(stored()).toEqual(kept.sort());
    expect(deleted().sort()).toEqual(leaseFiles.sort());
    expect((await w.data.listMapPacks(w.as('ada'), oak())).map((p) => p.id)).toEqual([homePack.id]);
  });

  it('is refused to anyone but an admin of the club, and then removes nothing', async () => {
    const { lease } = await packsEverywhere();
    const before = stored();
    for (const who of ['max', 'gus']) {
      await expectCode(w.data.deleteProperty(w.as(who), oak(), lease.id), 'forbidden');
    }
    for (const who of ['eve', 'pat', 'nora']) {
      await expectCode(w.data.deleteProperty(w.as(who), oak(), lease.id), 'no_club_access');
    }
    expect(stored()).toEqual(before);
    expect(deleted()).toEqual([]);
    expect(await w.data.listProperties(w.as('ada'), oak())).toHaveLength(2);
  });
});

describe('deleting a property', () => {
  it('refused because the club map kept changing (409), it leaves its ready packs and files', async () => {
    const { lease, leasePacks } = await packsEverywhere();
    const before = stored();
    // Another admin's write lands before each of its tries, until it gives up.
    let version = 1000;
    w.interceptBefore(
      TransactWriteCommand,
      () => w.storeClubFields(oak(), { propertyVersion: ++version }),
      Infinity,
    );
    await expectCode(w.data.deleteProperty(w.as('ada'), oak(), lease.id), 'map_changed');
    expect(stored()).toEqual(before);
    expect(deleted()).toEqual([]);
    const packs = await w.data.listMapPacks(w.as('ada'), oak());
    expect(
      packs
        .filter((p) => p.propertyId === lease.id)
        .map((p) => p.id)
        .sort(),
    ).toEqual(leasePacks.map((p) => p.id).sort());
  });

  it('works with no packs, with packs whose files are gone, and again (not_found)', async () => {
    const bare = await addProperty('Bare', -88, 42);
    await w.data.deleteProperty(w.as('ada'), oak(), bare.id);

    const lease = await addProperty('Lease', -89, 41);
    const pack = await w.readyPack('Oak Ridge', lease.id);
    for (const key of filesOf(oak(), pack.id)) w.packFiles.keys.delete(key);
    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);
    expect(await w.data.listMapPacks(w.as('ada'), oak())).toEqual([]);

    await expectCode(w.data.deleteProperty(w.as('ada'), oak(), lease.id), 'not_found');
    // Nothing was there to delete: the store was never asked.
    expect(deleted()).toEqual([]);
  });
});

describe('deleting a pack', () => {
  it("removes that pack's files only (the service only: no one deletes packs by hand)", async () => {
    const { leasePacks } = await packsEverywhere();
    const [gone, other] = leasePacks;
    await expectCode(w.data.deleteMapPack(w.as('ada'), oak(), gone!.id), 'forbidden');
    expect(deleted()).toEqual([]);
    const goneFiles = filesOf(oak(), gone!.id);
    const before = stored();

    await w.data.deleteMapPack(SERVICE, oak(), gone!.id);

    expect(deleted().sort()).toEqual(goneFiles);
    expect(stored()).toEqual(before.filter((k) => !goneFiles.includes(k)));
    expect(filesOf(oak(), other!.id).length).toBeGreaterThan(1);
  });
});

describe('deleting a club', () => {
  it("removes every pack file of that club and no other club's", async () => {
    const { pinePack } = await packsEverywhere();
    const kept = [...filesOf(pine(), pinePack.id), SAMPLE, OTHER];
    await w.data.deleteClub(SERVICE, oak());
    expect(stored()).toEqual(kept.sort());
    expect(deleted().every((k) => k.startsWith(clubMapPacksPrefix(oak())))).toBe(true);
  });
});

describe('a pack deleted while it builds (the builder settles after uploading its files)', () => {
  it('uploaded after the delete: the settle is refused and removes them, and frees the club', async () => {
    const { lease, pack } = await building();
    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);
    w.packFiles.storePack(oak(), pack.id);

    await expectCode(settle(pack.id), 'not_found');
    await expectCode(w.data.failMapPack(SERVICE, oak(), pack.id, 'late'), 'not_found');

    expect(filesOf(oak(), pack.id)).toEqual([]);
    expect(await w.data.listMapPacks(w.as('ada'), oak())).toEqual([]);
    await expect(w.readyPack('Oak Ridge', w.property('Home Farm'))).resolves.toMatchObject({
      status: 'ready',
    });
  });

  it('settled between the delete removing the files and the pack: the delete removes them after', async () => {
    const { lease, pack } = await building();
    const list = w.packFiles.list.bind(w.packFiles);
    // The build uploads and settles right after the delete's first look at the files.
    jest.spyOn(w.packFiles, 'list').mockImplementationOnce(async (prefix) => {
      const found = await list(prefix);
      w.packFiles.storePack(oak(), pack.id);
      await settle(pack.id);
      return found;
    });

    await w.data.deleteProperty(w.as('ada'), oak(), lease.id);

    expect(filesOf(oak(), pack.id)).toEqual([]);
    expect(await w.data.listMapPacks(w.as('ada'), oak())).toEqual([]);
  });

  it('the same for a deleted club: no file of its pack is left', async () => {
    const { pack } = await building();
    await w.data.deleteClub(SERVICE, oak());
    w.packFiles.storePack(oak(), pack.id);
    await expectCode(settle(pack.id), 'not_found');
    expect(stored().filter((k) => k.startsWith(clubMapPacksPrefix(oak())))).toEqual([]);
  });

  it('never removes the files of a pack that is there but already settled', async () => {
    const pack = await w.readyPack('Oak Ridge', w.property('Home Farm'));
    const files = filesOf(oak(), pack.id);
    await expectCode(settle(pack.id), 'not_found');
    expect(filesOf(oak(), pack.id)).toEqual(files);
  });
});
