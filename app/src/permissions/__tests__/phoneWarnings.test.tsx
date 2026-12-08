import { IosAuthorizationStatus, type NotificationPermissionsStatus } from 'expo-notifications';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { answerAlerts } from '../../test-utils/alerts';
import { fakeAway } from '../../test-utils/fakeAway';
import { fakeNotificationsModule } from '../../test-utils/fakeNotifications';
import { PERMISSION_BUTTONS } from '../askPermission';
import { NOTIFICATIONS_PERMISSION_COPY } from '../notifications';
import { PERMISSION_FIXES } from '../reasons';
import { usePhoneWarnings } from '../usePhoneWarnings';

jest.mock(
  'expo-notifications',
  () => jest.requireActual('../../test-utils/fakeNotifications').fakeNotificationsModule,
);

const { getPermissionsAsync: get, requestPermissionsAsync: request } = fakeNotificationsModule;
const ios = (status: IosAuthorizationStatus) =>
  ({ granted: true, ios: { status } }) as unknown as NotificationPermissionsStatus;

beforeEach(() => {
  jest.restoreAllMocks();
  get.mockReset();
  request.mockReset();
});

async function warnings() {
  const away = fakeAway(false);
  const hook = await renderHook(() => usePhoneWarnings({ away }));
  const alerts = () => hook.result.current.find((w) => w.id === 'alerts');
  return { away, alerts, hook };
}

describe('the alerts warning (a locked phone)', () => {
  it('none while alerts are fully allowed', async () => {
    get.mockResolvedValue(ios(IosAuthorizationStatus.AUTHORIZED));
    const { hook } = await warnings();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(hook.result.current).toEqual([]);
  });

  it('refused: says alerts won’t reach a locked phone, with Open Settings', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    get.mockResolvedValue({ granted: false, canAskAgain: false });
    const { alerts } = await warnings();
    await waitFor(() => expect(alerts()?.title).toBe(PERMISSION_FIXES.alerts.title));
    expect(alerts()?.detail).toBe(PERMISSION_FIXES.alerts.denied);
    expect(alerts()?.action.label).toBe(PERMISSION_BUTTONS.openSettings);
    alerts()?.action.run();
    expect(open).toHaveBeenCalled();
  });

  it('iOS "Deliver Quietly" counts as not fully allowed; Allow alerts asks, then it clears', async () => {
    get.mockResolvedValue(ios(IosAuthorizationStatus.PROVISIONAL));
    const { alerts } = await warnings();
    await waitFor(() => expect(alerts()?.detail).toBe(PERMISSION_FIXES.alerts.quiet));
    expect(alerts()?.action.label).toBe(PERMISSION_FIXES.alerts.allow);

    const dialogs = answerAlerts(PERMISSION_BUTTONS.continue);
    request.mockImplementation(async () => {
      get.mockResolvedValue(ios(IosAuthorizationStatus.AUTHORIZED));
      return ios(IosAuthorizationStatus.AUTHORIZED);
    });
    await act(async () => alerts()?.action.run());
    await waitFor(() => expect(alerts()).toBeUndefined());
    expect(dialogs.mock.calls[0]![0]).toBe(NOTIFICATIONS_PERMISSION_COPY.askTitle);
  });

  it('checks again when the app comes back from Settings', async () => {
    get.mockResolvedValue({ granted: false, canAskAgain: false });
    const { away, alerts } = await warnings();
    await waitFor(() => expect(alerts()).toBeDefined());

    get.mockResolvedValue({ granted: true });
    await act(async () => {
      away.set(true);
      away.set(false);
    });
    await waitFor(() => expect(alerts()).toBeUndefined());
  });
});
