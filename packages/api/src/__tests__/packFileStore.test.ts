// The map pack files' S3 store (clients.ts mapPackFileStore) against a fake S3 over the in-memory
// pack bucket: it lists every page of one prefix, deletes in S3's batches, and fails on a partial
// delete so the pack, property or club can be deleted again.
import { randomUUID } from 'node:crypto';
import { DeleteObjectsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { MemoryPackFiles } from '@huntclub/club-data/testing';
import { mapPackFilesPrefix } from '@huntclub/shared';
import { mapPackFileStore } from '../clients';

const BUCKET = 'site-bucket';
const PAGE = 2;

/** S3's ListObjectsV2 (PAGE keys a page) and DeleteObjects over the in-memory bucket. */
function fakeS3(bucket: MemoryPackFiles, failKeys: string[] = []) {
  const sent: (ListObjectsV2Command | DeleteObjectsCommand)[] = [];
  const send = async (command: ListObjectsV2Command | DeleteObjectsCommand) => {
    sent.push(command);
    expect(command.input.Bucket).toBe(BUCKET);
    if (command instanceof ListObjectsV2Command) {
      const all = await bucket.list(command.input.Prefix ?? '');
      const start = Number(command.input.ContinuationToken ?? 0);
      const next = start + PAGE;
      return {
        Contents: all.slice(start, next).map((Key) => ({ Key })),
        IsTruncated: next < all.length,
        ...(next < all.length ? { NextContinuationToken: String(next) } : {}),
      };
    }
    const keys = (command.input.Delete?.Objects ?? []).map((o) => o.Key!);
    await bucket.delete(keys.filter((k) => !failKeys.includes(k)));
    const errors = keys.filter((k) => failKeys.includes(k)).map((Key) => ({ Key }));
    return errors.length > 0 ? { Errors: errors } : {};
  };
  return { s3: { send } as unknown as Pick<S3Client, 'send'>, sent };
}

const club = randomUUID();
const pack = randomUUID();

it("lists every page of one pack's prefix and deletes just those keys", async () => {
  const bucket = new MemoryPackFiles();
  const mine = bucket.storePack(club, pack);
  const others = [...bucket.storePack(club, randomUUID()), ...bucket.storePack(randomUUID(), pack)];
  const { s3, sent } = fakeS3(bucket);
  const store = mapPackFileStore(BUCKET, s3);

  const listed = await store.list(mapPackFilesPrefix(club, pack));
  expect(listed.sort()).toEqual([...mine].sort());
  expect(sent.length).toBe(Math.ceil(mine.length / PAGE));
  for (const c of sent) expect(c.input).toMatchObject({ Prefix: mapPackFilesPrefix(club, pack) });

  await store.delete(listed);
  expect(await bucket.list('')).toEqual([...others].sort());
});

it('deletes at most 1000 keys a request', async () => {
  const bucket = new MemoryPackFiles();
  const keys = Array.from({ length: 2001 }, (_, i) => `${mapPackFilesPrefix(club, pack)}${i}`);
  for (const key of keys) bucket.keys.add(key);
  const { s3, sent } = fakeS3(bucket);
  await mapPackFileStore(BUCKET, s3).delete(keys);
  expect(sent.map((c) => (c as DeleteObjectsCommand).input.Delete?.Objects?.length)).toEqual([
    1000, 1000, 1,
  ]);
  expect(bucket.keys.size).toBe(0);
});

it('fails when S3 could not delete a key, so the delete is tried again', async () => {
  const bucket = new MemoryPackFiles();
  const [stuck, ...rest] = bucket.storePack(club, pack);
  const { s3 } = fakeS3(bucket, [stuck!]);
  await expect(mapPackFileStore(BUCKET, s3).delete([stuck!, ...rest])).rejects.toThrow(
    'could not delete 1 map pack file(s)',
  );
});

it('lists nothing (one request) when the pack has no files', async () => {
  const { s3, sent } = fakeS3(new MemoryPackFiles());
  expect(await mapPackFileStore(BUCKET, s3).list(mapPackFilesPrefix(club, pack))).toEqual([]);
  expect(sent).toHaveLength(1);
});
