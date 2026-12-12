// Share links (launch order B3, the rename note's share line): the allow-list of source tags, how a
// tag goes into a link, and what the app's share sheet sends.
import { APP_NAME, FORMER_APP_NAME, WEB_DOMAINS, webOrigin } from '../app';
import {
  isShareRef,
  SHARE_APP,
  SHARE_REF_PARAM,
  SHARE_REFS,
  shareAppText,
  shareRefOf,
  siteShareUrl,
  withShareRef,
} from '../shareLinks';

describe('source tags (the allow-list)', () => {
  it('are share, party and invite, and nothing else', () => {
    expect(SHARE_REF_PARAM).toBe('ref');
    expect(SHARE_REFS).toEqual(['share', 'party', 'invite']);
    for (const ref of SHARE_REFS) expect(isShareRef(ref)).toBe(true);
    for (const other of ['Share', 'SHARE', 'newsletter', '', ' share', null, undefined, 1]) {
      expect(isShareRef(other)).toBe(false);
    }
  });

  it.each([
    ['?ref=share', 'share'],
    ['?ref=party', 'party'],
    ['ref=invite', 'invite'],
    ['?utm_source=x&ref=share', 'share'],
    ['?ref=newsletter', undefined],
    ['?ref=Share', undefined],
    ['?ref=', undefined],
    ['?ref=share%40example.com', undefined],
    ['', undefined],
  ])('shareRefOf(%j) is %j', (search, ref) => {
    expect(shareRefOf(search)).toBe(ref);
  });
});

describe('a tagged link', () => {
  it.each([
    ['/', '/?ref=share'],
    ['/download#beta', '/download?ref=share#beta'],
    ['/download?role=club_admin#beta', '/download?role=club_admin&ref=share#beta'],
    ['/?ref=invite', '/?ref=share'],
    ['https://example.com/', 'https://example.com/?ref=share'],
  ])('withShareRef(%j) is %j', (href, tagged) => {
    expect(withShareRef(href, 'share')).toBe(tagged);
  });

  it('reads back the tag it was given', () => {
    for (const ref of SHARE_REFS) {
      const url = new URL(siteShareUrl('dev', ref));
      expect(shareRefOf(url.search)).toBe(ref);
    }
  });

  it("goes to the public site's home page on the environment's domain, with no fragment", () => {
    expect(siteShareUrl('dev', 'share')).toBe(`https://${WEB_DOMAINS.dev}/?ref=share`);
    expect(siteShareUrl('dev', 'share').startsWith(webOrigin('dev'))).toBe(true);
    expect(siteShareUrl('dev', 'share')).not.toContain('#');
  });
});

describe("the app's share line", () => {
  it("says the rename note's line word for word, with the app's name and never the former one", () => {
    expect(SHARE_APP.message).toBe(
      `Hunting with no bars? ${APP_NAME} puts your whole club on a live map over Meshtastic radios, with no cell service. Free for hunters.`,
    );
    expect(SHARE_APP.action).toBe(`Share ${APP_NAME}`);
    expect(JSON.stringify(SHARE_APP)).not.toContain(FORMER_APP_NAME);
  });

  it('sends the line, then the tagged link', () => {
    const url = siteShareUrl('dev', 'share');
    expect(shareAppText(url)).toBe(`${SHARE_APP.message} ${url}`);
  });

  it('never words a share like an emergency call', () => {
    expect(JSON.stringify(SHARE_APP)).not.toMatch(/911|emergency|SOS/i);
  });
});
