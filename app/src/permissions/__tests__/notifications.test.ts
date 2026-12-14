import {
  getPermissionsAsync,
  IosAuthorizationStatus,
  requestPermissionsAsync,
  type NotificationPermissionsStatus,
} from 'expo-notifications';
import { Linking } from 'react-native';

import { answerAlerts } from '../../test-utils/alerts';
import { PERMISSION_BUTTONS } from '../askPermission';
import {
  ensureNotificationPermission,
  notificationAccess,
  notificationsAllowed,
  NOTIFICATIONS_PERMISSION_COPY,
} from '../notifications';

jest.mock(
  'expo-notifications',
  () => jest.requireActual('../../test-utils/fakeNotifications').fakeNotificationsModule,
);

const status = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as NotificationPermissionsStatus;
const iosStatus = (ios: IosAuthorizationStatus) =>
  ({
    granted: ios !== IosAuthorizationStatus.DENIED,
    ios: { status: ios },
  }) as NotificationPermissionsStatus;
const get = jest.mocked(getPermissionsAsync);
const request = jest.mocked(requestPermissionsAsync);

beforeEach(() => {
  jest.restoreAllMocks();
  get.mockReset();
  request.mockReset();
  jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
});

describe('ensureNotificationPermission', () => {
  it('skips the explanation when already allowed', async () => {
    get.mockResolvedValue(status(true));
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureNotificationPermission()).resolves.toBe(true);
    expect(alerts).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('explains, then asks for alerts and sound only', async () => {
    get.mockResolvedValue(status(false));
    request.mockResolvedValue(status(true));
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureNotificationPermission()).resolves.toBe(true);
    expect(alerts.mock.calls[0]![0]).toBe(NOTIFICATIONS_PERMISSION_COPY.askTitle);
    expect(request).toHaveBeenCalledWith({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
  });

  it('asks again from iOS provisional ("Deliver Quietly"): quiet is not fully allowed', async () => {
    get.mockResolvedValue(iosStatus(IosAuthorizationStatus.PROVISIONAL));
    request.mockResolvedValue(iosStatus(IosAuthorizationStatus.AUTHORIZED));
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    await expect(ensureNotificationPermission()).resolves.toBe(true);
    expect(alerts.mock.calls[0]![0]).toBe(NOTIFICATIONS_PERMISSION_COPY.askTitle);
    expect(request).toHaveBeenCalled();
  });

  it('a request that leaves iOS provisional is not a yes', async () => {
    get.mockResolvedValue(iosStatus(IosAuthorizationStatus.NOT_DETERMINED));
    request.mockResolvedValue(iosStatus(IosAuthorizationStatus.PROVISIONAL));
    answerAlerts((title) =>
      title === NOTIFICATIONS_PERMISSION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.notNow,
    );
    await expect(ensureNotificationPermission()).resolves.toBe(false);
  });
});

describe('ensureNotificationPermission', () => {
  it('offers Settings when refused', async () => {
    get.mockResolvedValue(status(false));
    request.mockResolvedValue(status(false));
    const alerts = answerAlerts((title) =>
      title === NOTIFICATIONS_PERMISSION_COPY.deniedTitle
        ? PERMISSION_BUTTONS.openSettings
        : PERMISSION_BUTTONS.continue,
    );
    await expect(ensureNotificationPermission()).resolves.toBe(false);
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([
      NOTIFICATIONS_PERMISSION_COPY.askTitle,
      NOTIFICATIONS_PERMISSION_COPY.deniedTitle,
    ]);
    expect(Linking.openSettings).toHaveBeenCalled();
  });
});

describe('notificationAccess (never asks)', () => {
  it.each([
    [iosStatus(IosAuthorizationStatus.AUTHORIZED), 'allowed', true],
    [iosStatus(IosAuthorizationStatus.PROVISIONAL), 'quiet', true],
    [iosStatus(IosAuthorizationStatus.NOT_DETERMINED), 'ask', false],
    [iosStatus(IosAuthorizationStatus.DENIED), 'denied', false],
    [status(true), 'allowed', true],
    [status(false, true), 'ask', false],
    [status(false, false), 'denied', false],
  ])('%j reads %s (posts: %s)', async (phone, access, posts) => {
    get.mockResolvedValue(phone);
    await expect(notificationAccess()).resolves.toBe(access);
    // Quiet still posts: a quiet notice beats none.
    await expect(notificationsAllowed()).resolves.toBe(posts);
    expect(request).not.toHaveBeenCalled();
  });
});
