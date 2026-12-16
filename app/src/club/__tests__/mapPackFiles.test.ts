// A club map pack's archive on the phone: a rebuilt pack keeps its file name, so the new download
// replaces the old file. If that fails, the old archive must still be there (the database points
// to it). The fake file system acts as the native one on iOS and Android: a move fails when the
// destination exists, and points the File it was called on at the new place.
import { DISK_SPACE_MARGIN_BYTES, NotEnoughSpaceError } from '../../storage/diskSpace';
import { failNextMoveTo, fakeDisk, fakeServer, fakeSpace } from '../../test-utils/fakeFileSystem';
import { CONTOUR_ARCHIVE } from '@huntclub/shared';

import {
  appMapPackFiles,
  BadMapPackError,
  clubMapPackFile,
  clubPackExtractFile,
} from '../mapPackFiles';
import { clubMapPackFileName, clubPackExtractFileName } from '../mapPacks';

jest.mock(
  'expo-file-system',
  () =>
    jest.requireActual<typeof import('../../test-utils/fakeFileSystem')>(
      '../../test-utils/fakeFileSystem',
    ).fakeFileSystemModule,
);

const PACK = 'pack-1';
const archive = (id = PACK) => clubMapPackFile(id).uri;
const folder = 'file:///docs/club-map-packs';
/** A PMTiles v3 archive: the magic, the version, then the rest. */
const pmtiles = (rest: string) => `PMTiles\x03${rest}`;
/** Serves a PMTiles archive at `url`; returns its size. */
const serve = (url: string, body = pmtiles(url)) => {
  fakeServer.set(url, body);
  return body.length;
};
const archiveFile = (url: string, sizeBytes = serve(url)) => ({
  name: clubMapPackFileName(PACK),
  url,
  sizeBytes,
});
const download = (url: string, size?: number) => appMapPackFiles.download([archiveFile(url, size)]);
const saved = (id = PACK) => appMapPackFiles.exists([clubMapPackFileName(id)]);

beforeEach(() => {
  fakeDisk.clear();
  failNextMoveTo.clear();
  fakeServer.clear();
  fakeSpace.free = 10 * DISK_SPACE_MARGIN_BYTES;
});

it('saves a new pack under its own name, leaving nothing else behind', async () => {
  await download('https://maps/v1');
  expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  expect(saved()).toBe(true);
});

it('replaces a rebuilt pack with the new archive', async () => {
  await download('https://maps/v1');
  await download('https://maps/v2');
  expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v2')]]);
});

it('keeps the old archive in place when the new one cannot be moved in, and no .part', async () => {
  await download('https://maps/v1');
  failNextMoveTo.add(archive());
  await expect(download('https://maps/v2')).rejects.toThrow('move failed');
  expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
});

it('clears an archive left aside by an earlier interrupted replace', async () => {
  await download('https://maps/v1');
  fakeDisk.set(`${archive()}.old`, pmtiles('v0'));
  await download('https://maps/v2');
  expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v2')]]);
});

describe('a download that is not the archive listed is refused, and the old pack kept', () => {
  beforeEach(() => download('https://maps/v1'));

  it("a captive portal's sign-in page", async () => {
    const page = '<!doctype html><html><body>Sign in to Wi-Fi</body></html>';
    serve('https://maps/v2', page);
    await expect(download('https://maps/v2', page.length)).rejects.toThrow(BadMapPackError);
    expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });

  it('cut short (not the size listed)', async () => {
    const size = serve('https://maps/v2');
    await expect(download('https://maps/v2', size + 100)).rejects.toThrow(BadMapPackError);
    expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });

  it('a failed download leaves no .part', async () => {
    await expect(download('https://maps/gone', 10)).rejects.toThrow();
    expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });
});

it('refuses a download with too little room for it and the margin, fetching nothing', async () => {
  const size = serve('https://maps/v1');
  fakeSpace.free = size + DISK_SPACE_MARGIN_BYTES - 1;
  await expect(download('https://maps/v1', size)).rejects.toThrow(NotEnoughSpaceError);
  expect([...fakeDisk]).toEqual([]);
  fakeSpace.free = size + DISK_SPACE_MARGIN_BYTES;
  await download('https://maps/v1', size);
  expect(saved()).toBe(true);
});

describe('tidy at startup', () => {
  it('removes files the database does not list and stale .part and .old files', async () => {
    fakeDisk.set(archive('kept'), pmtiles('k'));
    fakeDisk.set(archive('unlisted'), pmtiles('u'));
    fakeDisk.set(`${archive('kept')}.part`, 'half');
    fakeDisk.set(`${archive('kept')}.old`, pmtiles('older'));
    fakeDisk.set(`${folder}/notes.txt`, 'x');
    await appMapPackFiles.tidy(new Set(['kept']));
    expect([...fakeDisk]).toEqual([[archive('kept'), pmtiles('k')]]);
  });

  it('puts back an archive set aside by a replace the app stopped in the middle of', async () => {
    fakeDisk.set(`${archive('kept')}.old`, pmtiles('k'));
    fakeDisk.set(`${archive('kept')}.part`, pmtiles('new, unchecked'));
    await appMapPackFiles.tidy(new Set(['kept']));
    expect([...fakeDisk]).toEqual([[archive('kept'), pmtiles('k')]]);
  });
});

describe("a pack's extracts, beside its archive", () => {
  const contours = () => clubPackExtractFile(PACK, CONTOUR_ARCHIVE).uri;
  const extractFile = (url: string, sizeBytes = serve(url)) => ({
    name: clubPackExtractFileName(PACK, CONTOUR_ARCHIVE),
    url,
    sizeBytes,
  });

  it('saves each one with the archive, and removes them together', async () => {
    await appMapPackFiles.download([archiveFile('https://maps/v1'), extractFile('https://c/v1')]);
    expect(new Map(fakeDisk)).toEqual(
      new Map([
        [archive(), pmtiles('https://maps/v1')],
        [contours(), pmtiles('https://c/v1')],
      ]),
    );
    expect(
      appMapPackFiles.exists([
        clubMapPackFileName(PACK),
        clubPackExtractFileName(PACK, CONTOUR_ARCHIVE),
      ]),
    ).toBe(true);
    await appMapPackFiles.remove(PACK);
    expect([...fakeDisk]).toEqual([]);
  });

  it('moves nothing into place when one is not the archive listed', async () => {
    await download('https://maps/v1');
    const page = '<html>Sign in</html>';
    serve('https://c/v2', page);
    await expect(
      appMapPackFiles.download([
        archiveFile('https://maps/v2'),
        extractFile('https://c/v2', page.length),
      ]),
    ).rejects.toThrow(BadMapPackError);
    expect([...fakeDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });
});

describe("tidy and a pack's extracts", () => {
  it("keeps them with their pack's archive, and clears an unlisted pack's", async () => {
    fakeDisk.set(archive('kept'), pmtiles('k'));
    fakeDisk.set(clubPackExtractFile('kept', CONTOUR_ARCHIVE).uri, pmtiles('kc'));
    fakeDisk.set(clubPackExtractFile('gone', CONTOUR_ARCHIVE).uri, pmtiles('gc'));
    fakeDisk.set(`${clubPackExtractFile('kept', CONTOUR_ARCHIVE).uri}.part`, 'half');
    await appMapPackFiles.tidy(new Set(['kept']));
    expect(new Map(fakeDisk)).toEqual(
      new Map([
        [archive('kept'), pmtiles('k')],
        [clubPackExtractFile('kept', CONTOUR_ARCHIVE).uri, pmtiles('kc')],
      ]),
    );
  });
});
