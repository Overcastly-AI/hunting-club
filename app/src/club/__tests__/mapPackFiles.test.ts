// A club map pack's archive on the phone: a rebuilt pack keeps its file name, so the new download
// replaces the old file. If that fails, the old archive must still be there (the database points
// to it). The fake file system acts as the native one on iOS and Android: a move fails when the
// destination exists, and points the File it was called on at the new place.
import { appMapPackFiles, clubMapPackFile } from '../mapPackFiles';

const mockDisk = new Map<string, string>();
const mockFailOnce = new Set<string>();

jest.mock('expo-file-system', () => {
  const join = (parent: { uri: string } | string, name?: string) =>
    typeof parent === 'string' ? parent : `${parent.uri}/${name}`;
  class Directory {
    uri: string;
    constructor(parent: { uri: string }, name: string) {
      this.uri = join(parent, name);
    }
    create() {}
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
      mockDisk.set(to.uri, url);
    }
  }
  return { Directory, File, Paths: { document: { uri: 'file:///docs' } } };
});

const PACK = 'pack-1';
const archive = () => clubMapPackFile(PACK).uri;

beforeEach(() => {
  mockDisk.clear();
  mockFailOnce.clear();
});

it('saves a new pack under its own name, leaving nothing else behind', async () => {
  expect(await appMapPackFiles.download('https://maps/v1', PACK)).toBe(archive());
  expect([...mockDisk]).toEqual([[archive(), 'https://maps/v1']]);
});

it('replaces a rebuilt pack with the new archive', async () => {
  await appMapPackFiles.download('https://maps/v1', PACK);
  expect(await appMapPackFiles.download('https://maps/v2', PACK)).toBe(archive());
  expect([...mockDisk]).toEqual([[archive(), 'https://maps/v2']]);
});

it('keeps the old archive in place when the new one cannot be moved in', async () => {
  await appMapPackFiles.download('https://maps/v1', PACK);
  mockFailOnce.add(archive());
  await expect(appMapPackFiles.download('https://maps/v2', PACK)).rejects.toThrow('move failed');
  expect(mockDisk.get(archive())).toBe('https://maps/v1');
});

it('clears an archive left aside by an earlier interrupted replace', async () => {
  await appMapPackFiles.download('https://maps/v1', PACK);
  mockDisk.set(`${archive()}.old`, 'https://maps/v0');
  await appMapPackFiles.download('https://maps/v2', PACK);
  expect([...mockDisk]).toEqual([[archive(), 'https://maps/v2']]);
});
