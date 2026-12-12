// Share Overcastly (launch order B3, the rename note's share line): the Club tab's About row opens
// the phone's own share sheet with the line and the site's link tagged ?ref=share, the same on
// iPhone and Android, with no call to our servers (free hunters have no account).
import { APP_NAME, webOrigin } from '@huntclub/shared/app';
import { SHARE_APP, shareAppText, shareRefOf } from '@huntclub/shared/shareLinks';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import { ENVIRONMENT_NAME } from '../../club/environment';
import { mockShare, sharedText } from '../../test-utils/crashFixtures';
import { hitHeight } from '../../test-utils/a11yAudit';
import { asPhone } from '../../test-utils/platform';
import { sizes } from '../../theme';
import { AboutSection } from '../AboutSection';
import { SHARE_APP_URL } from '../shareApp';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => jest.restoreAllMocks());

const shareRow = () =>
  screen.getByRole('button', { name: `${SHARE_APP.action}. ${SHARE_APP.detail}` });

describe('the share link', () => {
  it("is the public site's home page on the app's environment, tagged as shared from the app", () => {
    const url = new URL(SHARE_APP_URL);
    expect(url.origin).toBe(webOrigin(ENVIRONMENT_NAME));
    expect(url.pathname).toBe('/');
    expect(shareRefOf(url.search)).toBe('share');
    expect(url.hash).toBe('');
  });
});

describe.each(['ios', 'android'] as const)('Share Overcastly on %s', (os) => {
  it(`opens the share sheet with the line and the link (${os})`, async () => {
    asPhone(os);
    const share = mockShare();
    const fetchSpy = jest.spyOn(globalThis, 'fetch' as never);
    await render(<AboutSection />);
    expect(SHARE_APP.action).toBe(`Share ${APP_NAME}`);
    expect(hitHeight(shareRow())).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(shareRow());
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith(
      { title: APP_NAME, message: shareAppText(SHARE_APP_URL) },
      { dialogTitle: APP_NAME, subject: APP_NAME },
    );
    // The link is in the message itself on both phones (iOS's separate `url` has no Android twin).
    expect(sharedText(share)).toBe(`${SHARE_APP.message} ${SHARE_APP_URL}`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it(`stays quiet when the sheet is closed or will not open (${os})`, async () => {
    asPhone(os);
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('no share sheet'));
    await render(<AboutSection />);
    await fireEvent.press(shareRow());
    expect(shareRow()).toBeVisible();
  });
});
