import { expect, type SmokeContext } from '../context';
import { tileHostOrigin } from './tileJson';

/** The tile host's root must not list the tile bucket (UAT 2026-12-11): S3's 403, or a 404. */
export async function tileHostRoot({ check, config, fetch }: SmokeContext) {
  const tileHost = tileHostOrigin(config);
  await check(`tile host root ${tileHost}/ does not list the bucket`, async () => {
    const res = await fetch(`${tileHost}/`);
    expect(res.status === 403 || res.status === 404, `GET → ${res.status}`);
    expect(!(await res.text()).includes('ListBucketResult'), 'body is a bucket listing');
    return `GET → ${res.status}, no listing`;
  });
}
