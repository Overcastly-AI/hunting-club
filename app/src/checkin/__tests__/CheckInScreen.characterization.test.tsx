// Characterization tests (docs/QUALITY_BAR.md section 8) pinning what Check In does today, ahead of
// splitting the screen: what each mode sends, the words after a send, the club map being behind,
// Show my exact location, no radio, and the precise location a pin needs on iOS and Android.
import { CheckInError, LocationPrivacy } from '@huntclub/core';
import { CheckInMode, type DeliveryResult } from '@huntclub/mesh';
import { SHOW_EXACT_LOCATION, SOMETHING_WENT_WRONG } from '@huntclub/shared';
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { PermissionsAndroid } from 'react-native';

import { locationAccuracy, requestFullAccuracy } from '../../../modules/phone-settings';
import { useClubMapBehind, useClubOrNull } from '../../club/ClubProvider';
import { clubCopy } from '../../club/copy';
import { resetLocationPermissionForTests } from '../../permissions/location';
import { radioCopy } from '../../radio/copy';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import {
  CHECK_IN_HERE,
  CREEK_BOTTOM,
  checkInRadio,
  checkedInRadio,
  zonedRadio,
} from '../../test-utils/checkInFixtures';
import { renderCheckIn } from '../../test-utils/checkInScreen';
import { activateSlide, slideNames } from '../../test-utils/slideGesture';
import { placePhone } from '../../test-utils/fakeMapLibre';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import { useCheckInActions, type CheckInRadio } from '../CheckInRadio';
import { BACK_TO_MAP, WHERE_ARE_YOU_HUNTING } from '../CheckInHeader';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);
// The club layer as Check In reads it: whether its map is behind, and the club the radio uses.
jest.mock('../../club/ClubProvider', () => ({
  ...jest.requireActual('../../club/ClubProvider'),
  useClubMapBehind: jest.fn(() => false),
  useClubOrNull: jest.fn(() => null),
}));

beforeEach(() => {
  answerPermissionAlerts();
  resetPhoneSettings();
  resetLocationPermissionForTests();
  placePhone(CHECK_IN_HERE);
});
afterEach(() => jest.restoreAllMocks());

async function show(radio: CheckInRadio | null, props = {}) {
  await renderCheckIn(radio, props);
  await screen.findByText(WHERE_ARE_YOU_HUNTING);
}
const pick = (mode: RegExp) => fireEvent.press(screen.getByRole('radio', { name: mode }));

describe('Check In: what each mode sends', () => {
  it('Right here, named: the pin where the phone is and the name typed', async () => {
    const radio = checkInRadio('party');
    await show(radio);
    await pick(/^Right here/);
    await fireEvent.changeText(screen.getByLabelText('Name this spot (optional)'), 'Big oak');
    await activateSlide('Slide to check in');
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Spot, name: 'Big oak', pin: CHECK_IN_HERE }),
    );
  });

  it('In a zone: the zone picked, named on the slide', async () => {
    const radio = checkInRadio('club');
    await show(radio);
    await pick(/^In a zone/);
    await fireEvent.press(await screen.findByRole('radio', { name: 'North 40' }));
    await activateSlide('Slide to check in at North 40');
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Zone, zoneId: 9 }),
    );
  });

  it('In a zone picks the zone the phone is in, until another is picked', async () => {
    const { radio } = zonedRadio();
    await show(radio);
    await pick(/^In a zone/);
    expect(await screen.findByRole('radio', { name: 'Creek Bottom' })).toBeSelected();
    await activateSlide('Slide to check in at Creek Bottom');
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Zone, zoneId: CREEK_BOTTOM }),
    );
  });
});

describe('Check In: around the slide', () => {
  it('with no radio, offers pairing in place of the slide', async () => {
    await show(null);
    expect(screen.getByText(radioCopy.needsRadio.checkIn)).toBeTruthy();
    expect(slideNames()).toEqual([]);
  });

  it('Back to the map closes it', async () => {
    const onClose = jest.fn();
    await show(checkInRadio('party'), { onClose });
    await fireEvent.press(screen.getByRole('button', { name: BACK_TO_MAP }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('runs onCheckedIn after a check-in, never after a change of mode', async () => {
    const onCheckedIn = jest.fn();
    await show(checkInRadio('party'), { onCheckedIn });
    await pick(/^On the move/);
    await activateSlide('Slide to check in');
    expect(onCheckedIn).toHaveBeenCalledTimes(1);

    const moving = checkedInRadio('party', { mode: CheckInMode.Moving });
    const changed = jest.fn();
    await renderCheckIn(moving, { onCheckedIn: changed });
    await pick(/^Right here/);
    await activateSlide('Slide to change mode');
    expect(moving.checkIns.checkIn).toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('Check In: the club layer', () => {
  it("says the club's map is behind beside the stands and zones only", async () => {
    jest.mocked(useClubMapBehind).mockReturnValue(true);
    await show(checkInRadio('club'));
    expect(screen.getByText(clubCopy.section.mapBehind)).toBeTruthy();
    await pick(/^In a zone/);
    expect(screen.getByText(clubCopy.section.mapBehind)).toBeTruthy();
    await pick(/^On the move/);
    expect(screen.queryByText(clubCopy.section.mapBehind)).toBeNull();
  });

  it('Show my exact location under Zone only saves the choice for the radio’s club', async () => {
    const setShowExact = jest.fn(async () => undefined);
    jest
      .mocked(useClubOrNull)
      .mockReturnValue({ radioClub: { clubId: 'club-1' }, setShowExact } as never);
    const privacy = new LocationPrivacy({ policy: 'zone' });
    await show({
      ...checkInRadio('club'),
      sharing: { privacy, share: null, policyWaiting: false, current: null, on: () => () => {} },
    });
    await fireEvent.press(screen.getByRole('switch', { name: SHOW_EXACT_LOCATION }));
    expect(setShowExact).toHaveBeenCalledWith('club-1', true);
  });
});

/** A party radio whose check-in send answers with `answer` (or throws it). */
function answering(answer: DeliveryResult | Error) {
  const radio = checkInRadio('party');
  jest.mocked(radio.checkIns.checkIn).mockImplementation(() => {
    if (answer instanceof Error) throw answer;
    return { result: Promise.resolve(answer) } as never;
  });
  return radio;
}

describe('Check In: the words after a send', () => {
  it.each([
    [{ status: 'acked' }, 'Checked in'],
    [{ status: 'sent' }, 'Checked in'],
    [{ status: 'cancelled' }, 'Cancelled'],
    [{ status: 'failed' }, 'Your radio didn’t send it. Check the radio and try again.'],
    [{ status: 'timeout' }, 'Your radio didn’t send it. Check the radio and try again.'],
    [new CheckInError('Check out first'), 'Check out first'],
    [new Error('boom'), SOMETHING_WENT_WRONG],
  ] as const)('%o: %s', async (answer, words) => {
    await show(answering(answer as DeliveryResult | Error));
    await pick(/^On the move/);
    await act(() => activateSlide('Slide to check in'));
    expect(await screen.findByText(words)).toBeTruthy();
  });

  it('says it is sending until the radio answers', async () => {
    await show(checkInRadio('party'));
    await pick(/^On the move/);
    await activateSlide('Slide to check in');
    expect(screen.getByText('Sending your check-in…')).toBeTruthy();
  });
});

describe('Check In: Right here needs a precise fix', () => {
  it('Android, precise location refused: the slide waits for your location', async () => {
    asPhone('android');
    const P = PermissionsAndroid.PERMISSIONS;
    jest
      .spyOn(PermissionsAndroid, 'check')
      .mockImplementation(async (permission) => permission === P.ACCESS_COARSE_LOCATION);
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('denied');
    await show(checkInRadio('party'));
    await pick(/^Right here/);
    expect(request).toHaveBeenCalledWith(P.ACCESS_FINE_LOCATION);
    expect(screen.getByRole('button', { name: 'Slide to check in' })).toBeDisabled();
    expect(screen.getByText('Waiting for your location')).toBeTruthy();
  });

  it('Android, precise location allowed: ready to slide', async () => {
    asPhone('android');
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    await show(checkInRadio('party'));
    await pick(/^Right here/);
    expect(screen.getByRole('button', { name: 'Slide to check in' })).toBeEnabled();
  });

  it.each([
    ['refused', 'reduced', false],
    ['allowed', 'full', true],
  ] as const)('iOS, Precise Location off and full accuracy %s', async (_name, answer, ready) => {
    asPhone('ios');
    jest.mocked(locationAccuracy).mockResolvedValue('reduced');
    jest.mocked(requestFullAccuracy).mockResolvedValue(answer);
    await show(checkInRadio('party'));
    await pick(/^Right here/);
    expect(requestFullAccuracy).toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Slide to check in' }).props.accessibilityState,
    ).toMatchObject({ disabled: !ready });
  });
});

describe('Check In: Right here when the phone refuses to answer', () => {
  it.each([
    [
      'iOS, the full accuracy prompt rejects',
      () => {
        asPhone('ios');
        jest.mocked(locationAccuracy).mockResolvedValue('reduced');
        jest.mocked(requestFullAccuracy).mockRejectedValue(new Error('CLLocationManager failed'));
      },
    ],
    [
      'Android, the precise location request rejects',
      () => {
        asPhone('android');
        const P = PermissionsAndroid.PERMISSIONS;
        jest
          .spyOn(PermissionsAndroid, 'check')
          .mockImplementation(async (permission) => permission === P.ACCESS_COARSE_LOCATION);
        jest.spyOn(PermissionsAndroid, 'request').mockRejectedValue(new Error('activity gone'));
      },
    ],
  ])('%s: the spinner stops and the slide waits for a fix', async (_name, phoneFails) => {
    phoneFails();
    await show(checkInRadio('party'));
    await pick(/^Right here/);
    expect(screen.queryByText('Getting your location…')).toBeNull();
    expect(screen.getByText('Waiting for your location')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Slide to check in' })).toBeDisabled();
  });
});

describe('useCheckInActions (Check In, the map sheet and Still out?)', () => {
  it('with no radio, sends nothing and says nothing', async () => {
    const { result } = await renderHook(() => useCheckInActions(null));
    expect([
      result.current.checkIn({ mode: CheckInMode.Moving }),
      result.current.extend(),
      result.current.checkOut(),
    ]).toEqual([false, false, false]);
    expect(result.current.status).toBeNull();
  });

  it('Still out? extends: says so while sending, then Extended', async () => {
    const radio = checkInRadio('party');
    let answer = (_: DeliveryResult) => undefined as void;
    radio.checkIns.extend = jest.fn(() => ({
      result: new Promise<DeliveryResult>((resolve) => {
        answer = resolve;
      }),
    })) as never;
    const { result } = await renderHook(() => useCheckInActions(radio));
    await act(async () => {
      expect(result.current.extend()).toBe(true);
    });
    expect(result.current.status).toEqual({
      tone: 'busy',
      text: 'Telling your party you’re staying out…',
    });
    await act(async () => answer({ status: 'acked' } as DeliveryResult));
    expect(result.current.status).toEqual({ tone: 'ok', text: 'Extended' });
  });
});
