/**
 * A stand-in for expo-file-system over an in-memory disk, acting as the native one on iOS and
 * Android: a move fails when the destination exists, and points the File it was called on at the
 * new place. Use with
 * `jest.mock('expo-file-system', () => jest.requireActual('…/test-utils/fakeFileSystem').fakeFileSystemModule)`.
 */

/** The files on the fake disk: uri to contents. */
export const fakeDisk = new Map<string, string>();
/** Destinations whose next move fails once. */
export const failNextMoveTo = new Set<string>();
/** What each URL serves. */
export const fakeServer = new Map<string, string>();
/** The free disk space the phone reports. */
export const fakeSpace = { free: 0 };

/** A path from a folder and a name, or a uri as given. */
const join = (parent: { uri: string } | string, name?: string) =>
  typeof parent === 'string' ? parent : `${parent.uri}/${name}`;

/** A folder: there while any file is under it. */
class Directory {
  uri: string;
  constructor(parent: { uri: string }, name: string) {
    this.uri = join(parent, name);
  }
  get exists() {
    return [...fakeDisk.keys()].some((uri) => uri.startsWith(`${this.uri}/`));
  }
  create() {}
  list() {
    return [...fakeDisk.keys()]
      .filter((uri) => uri.startsWith(`${this.uri}/`))
      .map((uri) => new File(uri));
  }
}

/** A file on the fake disk; a move points it at its new place. */
class File {
  uri: string;
  constructor(parent: { uri: string } | string, name?: string) {
    this.uri = join(parent, name);
  }
  get name() {
    return this.uri.slice(this.uri.lastIndexOf('/') + 1);
  }
  get exists() {
    return fakeDisk.has(this.uri);
  }
  get size() {
    return fakeDisk.get(this.uri)?.length ?? null;
  }
  open() {
    const bytes = Uint8Array.from(fakeDisk.get(this.uri)!, (c) => c.charCodeAt(0));
    return { readBytes: async (n: number) => bytes.slice(0, n), close() {} };
  }
  delete() {
    if (!fakeDisk.delete(this.uri)) throw new Error('no such file');
  }
  async move(to: File) {
    if (failNextMoveTo.delete(to.uri) || fakeDisk.has(to.uri) || !fakeDisk.has(this.uri)) {
      throw new Error('move failed');
    }
    fakeDisk.set(to.uri, fakeDisk.get(this.uri)!);
    fakeDisk.delete(this.uri);
    this.uri = to.uri;
  }
  static async downloadFileAsync(url: string, to: File) {
    const body = fakeServer.get(url);
    if (body === undefined) throw new Error('network');
    fakeDisk.set(to.uri, body);
  }
}

export const fakeFileSystemModule = {
  Directory,
  File,
  Paths: {
    document: { uri: 'file:///docs' },
    get availableDiskSpace() {
      return fakeSpace.free;
    },
  },
};
