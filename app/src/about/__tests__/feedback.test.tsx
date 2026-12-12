// Send feedback (Club tab → About), on iOS and Android alike, for free and club hunters with no
// account needed: a new email to FEEDBACK_EMAIL.to in the phone's mail app, its subject the app's
// name and this build, its body the template with this version and build; no mail app, the
// address to copy with a confirmation; never a network request.
import { APP_LABELS } from '@huntclub/shared';
import { APP_NAME, FEEDBACK_EMAIL, FORMER_APP_NAME } from '@huntclub/shared/app';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { Linking } from 'react-native';

import { hitHeight } from '../../test-utils/a11yAudit';
import { asPhone } from '../../test-utils/platform';
import { sizes } from '../../theme';
import { AboutSection } from '../AboutSection';
import { appBuild } from '../../crash/sentry';
import { feedbackMailUrl } from '../feedback';
import { feedbackCopy } from '../FeedbackRow';
import { MAIL_SCHEME } from '../mailScheme';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const BUILD = '42';
/** Every case runs as an iPhone and as an Android phone: equal features on both. */
const PLATFORMS = ['ios', 'android'] as const;

let fetchSpy: jest.SpiedFunction<typeof fetch>;
let canOpen: jest.SpiedFunction<typeof Linking.canOpenURL>;
let openURL: jest.SpiedFunction<typeof Linking.openURL>;
let setString: jest.SpiedFunction<typeof Clipboard.setStringAsync>;

// This build's number, as the stores give it (Jest's expo-constants has none).
beforeAll(() =>
  Object.defineProperty(Constants, 'nativeBuildVersion', { value: BUILD, configurable: true }),
);
afterAll(() => Reflect.deleteProperty(Constants, 'nativeBuildVersion'));

beforeEach(() => {
  // jest-expo's Linking is a mock already: each case counts its own calls.
  jest.clearAllMocks();
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  canOpen = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  setString = jest.spyOn(Clipboard, 'setStringAsync').mockResolvedValue(true);
});
afterEach(() => {
  // Nothing of Send feedback goes over the network: the mail app sends it, if the hunter does.
  expect(fetchSpy).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

/** Settings → About, and a tap on Send feedback. */
async function sendFeedback() {
  await render(<AboutSection />);
  const row = screen.getByRole('button', { name: `${feedbackCopy.title}. ${feedbackCopy.detail}` });
  expect(hitHeight(row)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  await fireEvent.press(row);
}

it('names the app and this build in the subject, the version and build in the body, never the former name', () => {
  const { version } = appBuild();
  const url = new URL(feedbackMailUrl());
  const subject = url.searchParams.get('subject');
  const body = url.searchParams.get('body');
  expect(subject).toBe(`${APP_NAME} feedback (build ${BUILD})`);
  expect(body).toBe(FEEDBACK_EMAIL.body({ version, build: BUILD }));
  expect(body).toContain('What happened?');
  expect(body).toContain('What did you expect to happen?');
  expect(body).toContain(`${APP_NAME} ${version} (build ${BUILD})`);
  for (const words of [subject, body]) expect(words).not.toContain(FORMER_APP_NAME);
  expect(APP_LABELS.sendFeedback).toBe(feedbackCopy.title);
});

it.each(PLATFORMS)('%s: opens a new email to us in the mail app', async (os) => {
  asPhone(os);
  await sendFeedback();
  expect(canOpen).toHaveBeenCalledWith(feedbackMailUrl());
  expect(openURL).toHaveBeenCalledTimes(1);
  const url = new URL(openURL.mock.calls[0]![0]);
  expect(url.protocol).toBe(`${MAIL_SCHEME}:`);
  expect(url.pathname).toBe(FEEDBACK_EMAIL.to);
  expect(url.searchParams.get('subject')).toBe(FEEDBACK_EMAIL.subject(BUILD));
  expect(url.searchParams.get('body')).toContain(`(build ${BUILD})`);
  expect(screen.queryByText(feedbackCopy.noMail.title)).toBeNull();
});

it.each(PLATFORMS)(
  '%s: with no mail app, offers the address to copy and says once it is copied',
  async (os) => {
    asPhone(os);
    canOpen.mockResolvedValue(false);
    await sendFeedback();
    expect(openURL).not.toHaveBeenCalled();
    expect(await screen.findByText(feedbackCopy.noMail.title)).toBeVisible();
    expect(screen.getByText(FEEDBACK_EMAIL.to)).toBeVisible();
    expect(screen.queryByText(feedbackCopy.noMail.copied)).toBeNull();
    const copy = screen.getByRole('button', { name: feedbackCopy.noMail.copy });
    expect(hitHeight(copy)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(copy);
    expect(setString).toHaveBeenCalledWith(FEEDBACK_EMAIL.to);
    expect(await screen.findByText(feedbackCopy.noMail.copied)).toBeVisible();
  },
);

it.each(PLATFORMS)('%s: offers the address too when the mail app will not open', async (os) => {
  asPhone(os);
  openURL.mockRejectedValue(new Error('no activity'));
  await sendFeedback();
  expect(await screen.findByText(feedbackCopy.noMail.title)).toBeVisible();
});

it.each(PLATFORMS)('%s: where the phone cannot copy, says to write it down', async (os) => {
  asPhone(os);
  canOpen.mockResolvedValue(false);
  setString.mockRejectedValue(new Error('no clipboard'));
  await sendFeedback();
  await fireEvent.press(await screen.findByRole('button', { name: feedbackCopy.noMail.copy }));
  expect(await screen.findByText(feedbackCopy.noMail.cannotCopy)).toBeVisible();
  expect(screen.getByText(FEEDBACK_EMAIL.to)).toBeVisible();
});
