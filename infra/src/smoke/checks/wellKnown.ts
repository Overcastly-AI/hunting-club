// Universal-link files: exactly what infra publishes.
import { wellKnownFiles } from '../../well-known';
import { expect, isMissing, type SmokeContext } from '../context';

/** The universal-link files infra knows about; each is either published or absent. */
const WELL_KNOWN_KEYS = ['.well-known/apple-app-site-association', '.well-known/assetlinks.json'];

export async function wellKnown({ check, config, fetch, site }: SmokeContext) {
  const published = new Map(wellKnownFiles(config.appLinks).map((f) => [f.key, f.body]));
  for (const key of WELL_KNOWN_KEYS) {
    await check(`/${key} matches infra`, async () => {
      const res = await fetch(`${site}/${key}`);
      const expected = published.get(key);
      if (expected === undefined) {
        expect(isMissing(res.status), `not published by infra, but GET → ${res.status}`);
        return `not published yet (GET → ${res.status})`;
      }
      expect(res.status === 200, `GET → ${res.status}`);
      expect(/application\/json/.test(res.headers.get('content-type') ?? ''), 'not JSON');
      const body: unknown = JSON.parse(await res.text());
      expect(JSON.stringify(body) === JSON.stringify(expected), 'content differs from infra');
      return 'GET → 200 JSON, same as infra';
    });
  }
}
