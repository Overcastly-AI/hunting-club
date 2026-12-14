// The Check In screen under Zone only: what the club sees, and a zone taken as a stand is.
import { LocationPrivacy } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';
import {
  SHOW_EXACT_LOCATION,
  STAND_IN_OCCUPIED_ZONE,
  ZONE_ONLY_CHECK_IN_NOTE,
  ZONE_TAKEN_REASON,
  messageHunter,
  zoneTakenTitle,
} from '@huntclub/shared';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { hitHeight } from '../../test-utils/a11yAudit';
import {
  checkInRadio,
  RUTH,
  SAM,
  SAM_ZONE_ONLY,
  zonedRadio,
} from '../../test-utils/checkInFixtures';
import {
  checkInScreenHooks,
  modeNames,
  renderCheckIn,
  showCheckIn,
} from '../../test-utils/checkInScreen';
import { activateSlide } from '../../test-utils/slideGesture';
import { sizes } from '../../theme';
import type { CheckInRadio } from '../CheckInRadio';
import type { HeardCheckIn } from '../occupancy';
import { WHERE_ARE_YOU_HUNTING } from '../CheckInHeader';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
// A phone with a home indicator (or Android's gesture bar): 34 px of bottom inset.
const mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => mockInsets,
}));

checkInScreenHooks();

describe('Check In under Zone only (Location privacy)', () => {
  const withSharing = (policy: 'exact' | 'zone') => {
    const privacy = new LocationPrivacy({ policy });
    const radio: CheckInRadio = {
      ...checkInRadio('club'),
      sharing: { privacy, share: null, policyWaiting: false, current: null, on: () => () => {} },
    };
    return { radio, privacy };
  };

  it('says the club sees the zone, not the spot, until the hunter shows their exact location', async () => {
    const { radio, privacy } = withSharing('zone');
    await showCheckIn(radio);
    expect(screen.getByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeTruthy();
    await act(async () => privacy.setShowExact(true));
    expect(screen.queryByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeNull();
  });

  it('says nothing about zones under Exact, or for a free party', async () => {
    await showCheckIn(withSharing('exact').radio);
    expect(screen.queryByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeNull();
    expect(screen.queryByText(SHOW_EXACT_LOCATION)).toBeNull();
  });
});

async function showZoned(checkIns: readonly HeardCheckIn[] = [SAM_ZONE_ONLY]) {
  const { radio, hear } = zonedRadio(checkIns);
  const onMessage = jest.fn();
  await renderCheckIn(radio, { onMessage });
  await screen.findByText(WHERE_ARE_YOU_HUNTING);
  return { radio, hear, onMessage };
}

describe('an occupied zone under Zone only (owner rule 2026-12-08): taken, as a stand is', () => {
  it("takes the zone's stands with no name on them; the stand picker lists them last", async () => {
    await showZoned();
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    await screen.findByText('0.3 mi');
    expect(modeNames().slice(4)).toEqual([
      'Pond Box. Ground blind, available, 0.3 mi away',
      'Creek Stand. Dale B. is here, 730 ft away',
      `Oak Ridge. ${STAND_IN_OCCUPIED_ZONE}, 0.2 mi away`,
    ]);
    expect(screen.getByRole('radio', { name: /^Oak Ridge/ })).toBeDisabled();
    // No stand names Sam: which one would say where he is. The zone's notice names him.
    expect(modeNames().slice(4).join()).not.toMatch(/Sam L\./);
    expect(screen.getByText(zoneTakenTitle('Creek Bottom'))).toBeTruthy();
  });

  it('takes the zone itself in In a zone, naming who is there, and never suggests it', async () => {
    await showZoned();
    await fireEvent.press(screen.getByRole('radio', { name: /^In a zone/ }));
    const creek = await screen.findByRole('radio', { name: 'Creek Bottom. Sam L. is here' });
    expect(creek).toBeDisabled();
    expect(creek).not.toBeSelected();
    expect(screen.getByRole('radio', { name: 'North 40' })).toBeEnabled();
  });

  it('refuses a spot in it: the slide waits, with Message for each hunter there', async () => {
    const { radio, onMessage } = await showZoned([SAM_ZONE_ONLY, { ...SAM_ZONE_ONLY, node: RUTH }]);
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    expect(await screen.findByText(zoneTakenTitle('Creek Bottom'))).toBeTruthy();
    expect(screen.getByText(/^Sam L\. and Ruth K\. are here\./)).toBeTruthy();
    expect(screen.getByText(ZONE_TAKEN_REASON)).toBeTruthy();
    const slider = screen.getByRole('button', { name: 'Slide to check in' });
    expect(slider).toBeDisabled();

    const message = screen.getByRole('button', { name: messageHunter('Sam L.') });
    expect(screen.getByRole('button', { name: messageHunter('Ruth K.') })).toBeTruthy();
    expect(hitHeight(message)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(message);
    expect(onMessage).toHaveBeenCalledWith(SAM);
    expect(radio.checkIns.checkIn).not.toHaveBeenCalled();
  });
});

describe('an occupied zone under Zone only (owner rule 2026-12-08): taken, as a stand is', () => {
  it('frees the zone when its hunter checks out, and On the move is never refused', async () => {
    const { radio, hear } = await showZoned();
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    await screen.findByText(zoneTakenTitle('Creek Bottom'));
    await act(() => hear([]));
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await act(() => hear([SAM_ZONE_ONLY]));
    await fireEvent.press(screen.getByRole('radio', { name: /^On the move/ }));
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await activateSlide('Slide to check in');
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Moving }),
    );
  });

  it('changes nothing under Exact: a hunter sharing exact takes only their own stand', async () => {
    await showZoned([{ ...SAM_ZONE_ONLY, share: 'exact' as const }]);
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    await screen.findByText(WHERE_ARE_YOU_HUNTING);
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    expect(await screen.findByRole('radio', { name: /^Oak Ridge/ })).toBeEnabled();
  });
});
