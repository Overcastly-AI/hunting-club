import { expect, isMissing, type SmokeContext } from '../context';

/** Files that do not exist: CloudFront may list the bucket, so each must be a real 404. */
export const MISSING_FILES = ['/assets/smoke-missing.js'];

export async function missingFiles({ check, fetch, site }: SmokeContext) {
  for (const path of MISSING_FILES) {
    await check(`missing file ${path} is a 404`, async () => {
      const res = await fetch(`${site}${path}`);
      expect(isMissing(res.status), `GET ${path} → ${res.status}`);
      return `GET ${path} → 404`;
    });
  }
}
