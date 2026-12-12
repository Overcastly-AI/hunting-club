import { cspViolations } from '@huntclub/site/csp';
import { expect, type SmokeContext } from '../context';

export async function homeScripts({ check, fetch, pages, site }: SmokeContext) {
  await check(
    'home page has no inline code the CSP would block, and its scripts load',
    async () => {
      const blocked = cspViolations(pages.home);
      expect(blocked.length === 0, `CSP would block: ${blocked.join(', ')}`);
      const scripts = [...pages.home.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]!);
      for (const src of scripts) {
        const res = await fetch(`${site}${src}`);
        expect(res.status === 200, `GET ${src} → ${res.status}`);
      }
      return `no inline scripts, styles or handlers; ${scripts.length} script file(s) → 200`;
    },
  );
}
