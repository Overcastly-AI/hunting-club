import { JOIN_PAGE } from '@huntclub/site/routes';
import { expect, type SmokeContext } from '../context';

export async function invitePage({ check, fetch, site }: SmokeContext) {
  await check(`invite page ${JOIN_PAGE.path} is served noindex with no referrer`, async () => {
    const res = await fetch(`${site}${JOIN_PAGE.path}`);
    const body = await res.text();
    const referrer = res.headers.get('referrer-policy');
    expect(res.status === 200, `GET → ${res.status}`);
    expect(body.includes(`<title>${JOIN_PAGE.title}</title>`), 'not the invite page');
    expect(body.includes('<meta name="robots" content="noindex"/>'), 'no noindex meta');
    expect(referrer === 'no-referrer', `referrer-policy is ${referrer ?? 'missing'}`);
    // Its own invite script and the header menu's: every module script is self-hosted.
    const scripts = [...body.matchAll(/<script type="module" src="(\/assets\/[^"]+\.js)">/g)].map(
      (m) => m[1]!,
    );
    expect(scripts.length > 0, 'no self-hosted script');
    for (const script of scripts) {
      const js = await fetch(`${site}${script}`);
      expect(js.status === 200, `GET ${script} → ${js.status}`);
    }
    return `GET → 200, noindex, no-referrer, ${scripts.join(', ')} → 200`;
  });
}
