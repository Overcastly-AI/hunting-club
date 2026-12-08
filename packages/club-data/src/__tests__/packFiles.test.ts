// The scoping of pack file removal (packFiles.ts): a prefix built only from checked ids, and a
// store that lists anything outside it is refused before a single delete.
import { randomUUID } from 'node:crypto';
import { mapPackFilesPrefix } from '@huntclub/shared';
import type { Ctx } from '../db';
import { removeClubPackFiles, removePackFiles } from '../packFiles';
import { MemoryPackFiles } from '../testing/world';

const club = randomUUID();
const pack = randomUUID();
const ctxWith = (packFiles: MemoryPackFiles) => ({ packFiles }) as unknown as Ctx;

it('refuses ids that are not ids (they could widen the prefix), deleting nothing', async () => {
  const files = new MemoryPackFiles();
  files.storePack('sample', 'sample-1');
  files.storePack(club, pack);
  for (const [c, p] of [
    ['sample', 'sample-1'],
    ['', pack],
    [club, ''],
    [`${club}/x`, pack],
    [club, '*'],
  ] as const) {
    await expect(removePackFiles(ctxWith(files), c, p)).rejects.toThrow('bad id');
  }
  await expect(removeClubPackFiles(ctxWith(files), '')).rejects.toThrow('bad id');
  await expect(removeClubPackFiles(ctxWith(files), 'sample')).rejects.toThrow('bad id');
  expect(files.deletes).toEqual([]);
});

it('refuses a store that lists a key outside the prefix, deleting nothing', async () => {
  const files = new MemoryPackFiles();
  files.storePack(club, pack);
  const rogue = Object.assign(Object.create(files) as MemoryPackFiles, {
    list: async (prefix: string) => [...(await files.list(prefix)), 'packs/elsewhere.pmtiles'],
  });
  await expect(removePackFiles(ctxWith(rogue), club, pack)).rejects.toThrow('outside the prefix');
  expect(files.deletes).toEqual([]);
});

it('deletes exactly the pack prefix once, and does nothing without a store', async () => {
  const files = new MemoryPackFiles();
  const mine = files.storePack(club, pack);
  files.storePack(club, randomUUID());
  await removePackFiles(ctxWith(files), club, pack);
  expect(files.deletes).toEqual([mine.sort()]);
  expect(mine.every((k) => k.startsWith(mapPackFilesPrefix(club, pack)))).toBe(true);
  await expect(removePackFiles({} as Ctx, club, pack)).resolves.toBeUndefined();
});
