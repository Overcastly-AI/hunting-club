import {
  clubMapPackFileNames,
  clubMapPackIdOf,
  type MapPackFiles,
  type PackFile,
} from '../club/mapPacks';

/**
 * Club map pack files on a pretend phone, by file name (`saved`; `packs()`: the packs they are
 * of). A download waits for `before` (to hold it on the way), and fails while `fail(true)`.
 */
export function fakeMapPackFiles(opts: { before?: (packId: string) => Promise<unknown> } = {}) {
  const saved = new Set<string>();
  let failing = false;
  const files = {
    download: jest.fn(async (pack: readonly PackFile[]) => {
      await opts.before?.(clubMapPackIdOf(pack[0]!.name)!);
      if (failing) throw new Error('network');
      for (const { name } of pack) saved.add(name);
    }),
    exists: (names: readonly string[]) => names.every((name) => saved.has(name)),
    remove: jest.fn(async (packId: string) => {
      for (const name of clubMapPackFileNames(packId)) saved.delete(name);
    }),
    tidy: jest.fn(async (_keep: ReadonlySet<string>) => undefined),
  } satisfies MapPackFiles;
  const packs = () => [...new Set([...saved].map((name) => clubMapPackIdOf(name)))];
  return { files, saved, packs, fail: (on: boolean) => (failing = on) };
}
