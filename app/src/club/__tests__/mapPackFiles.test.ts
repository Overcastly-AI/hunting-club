// A club map pack's archive on the phone: a rebuilt pack keeps its file name, so the new download
// replaces the old file. If that fails, the old archive must still be there (the database points
// to it). The fake file system acts as the native one on iOS and Android: a move fails when the
// destination exists, and points the File it was called on at the new place.
import { DISK_SPACE_MARGIN_BYTES, NotEnoughSpaceError } from '../../storage/diskSpace';
import { appMapPackFiles, BadMapPackError, clubMapPackFile } from '../mapPackFiles';

const mockDisk = new Map<string, string>();
const mockFailOnce = new Set<string>();
/** What each URL serves. */
const mockServer = new Map<string, string>();
const mockSpace = { free: 0 };

jest.mock('expo-file-system', () => {
  const join = (parent: { uri: string } | string, name?: string) =>
    typeof parent === 'string' ? parent : `${parent.uri}/${name}`;
  class Directory {
    uri: string;
    constructor(parent: { uri: string }, name: string) {
      this.uri = join(parent, name);
    }
    get exists() {
      return [...mockDisk.keys()].some((uri) => uri.startsWith(`${this.uri}/`));
    }
    create() {}
    list() {
      return [...mockDisk.keys()]
        .filter((uri) => uri.startsWith(`${this.uri}/`))
        .map((uri) => new File(uri));
    }
  }
  class File {
    uri: string;
    constructor(parent: { uri: string } | string, name?: string) {
      this.uri = join(parent, name);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    get size() {
      return mockDisk.get(this.uri)?.length ?? null;
    }
    open() {
      const bytes = Uint8Array.from(mockDisk.get(this.uri)!, (c) => c.charCodeAt(0));
      return { readBytes: async (n: number) => bytes.slice(0, n), close() {} };
    }
    delete() {
      if (!mockDisk.delete(this.uri)) throw new Error('no such file');
    }
    async move(to: File) {
      if (mockFailOnce.delete(to.uri) || mockDisk.has(to.uri) || !mockDisk.has(this.uri)) {
        throw new Error('move failed');
      }
      mockDisk.set(to.uri, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
      this.uri = to.uri;
    }
    static async downloadFileAsync(url: string, to: File) {
      const body = mockServer.get(url);
      if (body === undefined) throw new Error('network');
      mockDisk.set(to.uri, body);
    }
  }
  return {
    Directory,
    File,
    Paths: {
      document: { uri: 'file:///docs' },
      get availableDiskSpace() {
        return mockSpace.free;
      },
    },
  };
});

const PACK = 'pack-1';
const archive = (id = PACK) => clubMapPackFile(id).uri;
const folder = 'file:///docs/club-map-packs';
/** A PMTiles v3 archive: the magic, the version, then the rest. */
const pmtiles = (rest: string) => `PMTiles\x03${rest}`;
/** Serves a PMTiles archive at `url`; returns its size. */
const serve = (url: string, body = pmtiles(url)) => {
  mockServer.set(url, body);
  return body.length;
};
const download = (url: string, size = serve(url)) => appMapPackFiles.download(url, PACK, size);

beforeEach(() => {
  mockDisk.clear();
  mockFailOnce.clear();
  mockServer.clear();
  mockSpace.free = 10 * DISK_SPACE_MARGIN_BYTES;
});

it('saves a new pack under its own name, leaving nothing else behind', async () => {
  await download('https://maps/v1');
  expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  expect(appMapPackFiles.exists(PACK)).toBe(true);
});

it('replaces a rebuilt pack with the new archive', async () => {
  await download('https://maps/v1');
  await download('https://maps/v2');
  expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v2')]]);
});

it('keeps the old archive in place when the new one cannot be moved in, and no .part', async () => {
  await download('https://maps/v1');
  mockFailOnce.add(archive());
  await expect(download('https://maps/v2')).rejects.toThrow('move failed');
  expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
});

it('clears an archive left aside by an earlier interrupted replace', async () => {
  await download('https://maps/v1');
  mockDisk.set(`${archive()}.old`, pmtiles('v0'));
  await download('https://maps/v2');
  expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v2')]]);
});

describe('a download that is not the archive listed is refused, and the old pack kept', () => {
  beforeEach(() => download('https://maps/v1'));

  it("a captive portal's sign-in page", async () => {
    const page = '<!doctype html><html><body>Sign in to Wi-Fi</body></html>';
    serve('https://maps/v2', page);
    await expect(download('https://maps/v2', page.length)).rejects.toThrow(BadMapPackError);
    expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });

  it('cut short (not the size listed)', async () => {
    const size = serve('https://maps/v2');
    await expect(download('https://maps/v2', size + 100)).rejects.toThrow(BadMapPackError);
    expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });

  it('a failed download leaves no .part', async () => {
    await expect(appMapPackFiles.download('https://maps/gone', PACK, 10)).rejects.toThrow();
    expect([...mockDisk]).toEqual([[archive(), pmtiles('https://maps/v1')]]);
  });
});

it('refuses a download with too little room for it and the margin, fetching nothing', async () => {
  const size = serve('https://maps/v1');
  mockSpace.free = size + DISK_SPACE_MARGIN_BYTES - 1;
  await expect(download('https://maps/v1', size)).rejects.toThrow(NotEnoughSpaceError);
  expect([...mockDisk]).toEqual([]);
  mockSpace.free = size + DISK_SPACE_MARGIN_BYTES;
  await download('https://maps/v1', size);
  expect(appMapPackFiles.exists(PACK)).toBe(true);
});

describe('tidy at startup', () => {
  it('removes files the database does not list and stale .part and .old files', async () => {
    mockDisk.set(archive('kept'), pmtiles('k'));
    mockDisk.set(archive('unlisted'), pmtiles('u'));
    mockDisk.set(`${archive('kept')}.part`, 'half');
    mockDisk.set(`${archive('kept')}.old`, pmtiles('older'));
    mockDisk.set(`${folder}/notes.txt`, 'x');
    await appMapPackFiles.tidy(new Set(['kept']));
    expect([...mockDisk]).toEqual([[archive('kept'), pmtiles('k')]]);
  });

  it('puts back an archive set aside by a replace the app stopped in the middle of', async () => {
    mockDisk.set(`${archive('kept')}.old`, pmtiles('k'));
    mockDisk.set(`${archive('kept')}.part`, pmtiles('new, unchecked'));
    await appMapPackFiles.tidy(new Set(['kept']));
    expect([...mockDisk]).toEqual([[archive('kept'), pmtiles('k')]]);
  });
});
