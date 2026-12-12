import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { expect, type SmokeContext } from '../context';

export async function siteFormsEmptyBody({ check, fetch }: SmokeContext, waitlist: string) {
  await check(`site forms ${SITE_FORM_PATHS.waitlist} refuses an empty body`, async () => {
    // Signs no one up: an empty body is a 400 before the table or the rate limit is touched.
    const res = await fetch(waitlist, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '',
    });
    const body = JSON.parse(await res.text()) as { error?: { code?: string } };
    expect(res.status === 400, `empty POST → ${res.status}`);
    expect(body.error?.code === 'invalid', `error code ${body.error?.code}`);
    return 'empty POST → 400 invalid';
  });
}
