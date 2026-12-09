import type { MapPackFiles } from '../club/mapPacks';

/**
 * Club map pack archives on a pretend phone, by pack id (`saved`). A download waits for
 * `before` (to hold it on the way), and fails while `fail(true)`.
 */
export function fakeMapPackFiles(opts: { before?: (packId: string) => Promise<unknown> } = {}) {
  const saved = new Set<string>();
  let failing = false;
  const files = {
    download: jest.fn(async (_url: string, packId: string, _sizeBytes: number) => {
      await opts.before?.(packId);
      if (failing) throw new Error('network');
      saved.add(packId);
    }),
    exists: (packId: string) => saved.has(packId),
    remove: jest.fn(async (packId: string) => void saved.delete(packId)),
    tidy: jest.fn(async (_keep: ReadonlySet<string>) => undefined),
  } satisfies MapPackFiles;
  return { files, saved, fail: (on: boolean) => (failing = on) };
}
