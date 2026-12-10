// The Check In screen in the map-first design: the four modes, stands nearest first, the overdue
// line (sunset plus grace) and the slider.
import { UI_BORDER_WIDTH, UI_RING, uiThemes } from '@huntclub/design';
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
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { hitHeight } from '../../test-utils/a11yAudit';
import { answerPermissionAlerts } from '../../test-utils/alerts';
import {
  CHECK_IN_HERE,
  CREEK_BOTTOM,
  HUNTER_NAMES,
  checkedInRadio,
  checkInRadio,
  heardOccupancy,
  zonedRadio,
} from '../../test-utils/checkInFixtures';
import { placePhone } from '../../test-utils/fakeMapLibre';
import { sizes } from '../../theme';
import { KEYBOARD_SCROLL_PROPS } from '../../ui';
import { CheckInRadioContext, type CheckInRadio } from '../CheckInRadio';
import type { HeardCheckIn } from '../placement';
import { CHANGE_MODE } from '../modes';
import {
  CHECKED_IN,
  CheckInScreen,
  NOT_AT_A_STAND,
  PANEL_BOTTOM,
  WHERE_ARE_YOU_HUNTING,
  slideLabel,
} from '../CheckInScreen';
import { SLIDE_TO_CHECK_OUT } from '../CheckOutSheet';
import { STANDS_NEAREST_FIRST } from '../StandList';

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

beforeEach(() => {
  answerPermissionAlerts();
  placePhone(CHECK_IN_HERE);
});

async function show(radio: CheckInRadio) {
  await render(
    <CheckInRadioContext.Provider value={radio}>
      <CheckInScreen />
    </CheckInRadioContext.Provider>,
  );
  await screen.findByText(WHERE_ARE_YOU_HUNTING);
}

const modeNames = () => screen.getAllByRole('radio').map((node) => node.props.accessibilityLabel);

describe('Check In modes', () => {
  it('offers a club At a stand, In a zone, Right here and On the move, stand first', async () => {
    await show(checkInRadio('club'));
    // The four modes, then (At a stand is picked) the stands.
    expect(
      modeNames()
        .slice(0, 4)
        .map((label: string) => label.split('.')[0]),
    ).toEqual(['At a stand', 'In a zone', 'Right here', 'On the move']);
    expect(screen.getByRole('radio', { name: /^At a stand/ })).toBeSelected();
  });

  it('rings the picked mode 2 px in --primary, as a picked stand and basemap; the rest keep the edge', async () => {
    await show(checkInRadio('club'));
    const edge = (name: RegExp) =>
      StyleSheet.flatten(screen.getByRole('radio', { name }).props.style) as Record<
        string,
        unknown
      >;
    const { colors } = uiThemes.dark;
    expect([edge(/^At a stand/).borderWidth, edge(/^At a stand/).borderColor]).toEqual([
      UI_RING.width,
      colors.primary,
    ]);
    expect([edge(/^In a zone/).borderWidth, edge(/^In a zone/).borderColor]).toEqual([
      UI_BORDER_WIDTH,
      colors.border,
    ]);
    await fireEvent.press(screen.getByRole('radio', { name: /^On the move/ }));
    expect(edge(/^On the move/).borderColor).toBe(colors.primary);
    expect(edge(/^At a stand/).borderColor).toBe(colors.border);
  });

  it('needs no stand: a free party gets Right here and On the move', async () => {
    await show(checkInRadio('party'));
    expect(modeNames().map((label: string) => label.split('.')[0])).toEqual([
      'Right here',
      'On the move',
    ]);
    expect(screen.queryByText(STANDS_NEAREST_FIRST)).toBeNull();
  });

  it('lists the stands nearest first, taken ones last, with how far each is', async () => {
    await show(checkInRadio('club'));
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    await screen.findByText('0.2 mi');
    expect(screen.getByText(STANDS_NEAREST_FIRST)).toBeTruthy();
    const stands = modeNames().slice(4);
    expect(stands).toEqual([
      'Oak Ridge. Ladder stand, available, 0.2 mi away',
      'Pond Box. Ground blind, available, 0.3 mi away',
      'Creek Stand. Dale B. is here, 730 ft away',
    ]);
    expect(screen.getByRole('radio', { name: /^Creek Stand/ })).toBeDisabled();
  });

  it("marks a stand taken when another hunter's check-in there is heard, and frees it again", async () => {
    const radio = checkInRadio('club');
    const heard = heardOccupancy();
    radio.club = { ...radio.club!, ...heard };
    const [sam] = [...HUNTER_NAMES.keys()] as [number];
    await show(radio);
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    expect(await screen.findByRole('radio', { name: /^Oak Ridge/ })).toBeEnabled();

    await act(() => heard.hear([{ node: sam, standId: 1 }]));
    const taken = screen.getByRole('radio', { name: 'Oak Ridge. Sam L. is here, 0.2 mi away' });
    expect(taken).toBeDisabled();
    // Taken stands go last: Pond Box is now the nearest open one.
    expect(modeNames()[4]).toMatch(/^Pond Box/);

    await act(() => heard.hear([]));
    expect(screen.getByRole('radio', { name: /^Oak Ridge/ })).toBeEnabled();
    // Hearing others never sends our check-in.
    expect(radio.checkIns.checkIn).not.toHaveBeenCalled();
  });

  it('names the stand on the slider once one is picked, and checks in there', async () => {
    const radio = checkInRadio('club');
    await show(radio);
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    await fireEvent.press(await screen.findByRole('radio', { name: /^Oak Ridge/ }));
    const slider = screen.getByRole('button', { name: 'Slide to check in at Oak Ridge' });
    await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Stand, standId: 1 }),
    );
  });

  it('checks in on the move with no stand and no location', async () => {
    const radio = checkInRadio('party');
    await show(radio);
    await fireEvent.press(screen.getByRole('radio', { name: /^On the move/ }));
    expect(screen.getByText('Walking, stalking or on a drive')).toBeTruthy();
    const slider = screen.getByRole('button', { name: 'Slide to check in' });
    expect(slider).not.toBeDisabled();
    await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith({ mode: CheckInMode.Moving });
  });

  it('asks to name a spot right here', async () => {
    await show(checkInRadio('party'));
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    expect(screen.getByLabelText('Name this spot (optional)')).toBeTruthy();
  });

  it('says when the overdue alert goes out: sunset plus the grace time, never shooting hours', async () => {
    await show(checkInRadio('club'));
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    const line = await screen.findByText(/That is sunset plus 30 minutes\.$/);
    expect(line).toBeTruthy();
    expect(screen.getByText(/^\d{1,2}:\d{2} [AP]M$/)).toBeTruthy();
    expect(screen.queryByText(/shooting|legal|first light|last light/i)).toBeNull();
  });
});

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('Check In fits a phone (UI review 2026-12-03)', () => {
  it('draws the mode tiles 48 tall, icon beside the word', async () => {
    await show(checkInRadio('club'));
    for (const tile of screen.getAllByRole('radio').slice(0, 4)) {
      expect([flat(tile).minHeight, flat(tile).flexDirection]).toEqual([sizes.modeButton, 'row']);
    }
    expect(sizes.modeButton).toBe(sizes.minTapTarget);
  });

  it('draws the slide track 48 tall, the tap floor', async () => {
    await show(checkInRadio('club'));
    const track = screen.getByRole('button', { name: /^Slide to check in/ });
    expect(flat(track).minHeight).toBe(sizes.minTapTarget);
    expect(sizes.slideTrack).toBe(sizes.minTapTarget);
  });

  it('scrolls, and keeps Slide to check out clear of the bottom inset', async () => {
    const radio = checkedInRadio('club', { mode: CheckInMode.Moving });
    await render(
      <CheckInRadioContext.Provider value={radio}>
        <CheckInScreen />
      </CheckInRadioContext.Provider>,
    );
    expect(await screen.findByRole('button', { name: SLIDE_TO_CHECK_OUT })).toBeTruthy();
    expect(screen.getByTestId('check-in-scroll').type).toBe('RCTScrollView');
    // A spot's name field scrolls above the keyboard on iOS too (Android resizes on its own).
    expect(screen.getByTestId('check-in-scroll').props).toMatchObject(KEYBOARD_SCROLL_PROPS);
    expect(flat(screen.getByTestId('check-in-panel')).paddingBottom).toBe(
      PANEL_BOTTOM + mockInsets.bottom,
    );
  });
});

/** Every slide control on the screen, by its spoken name. */
const slides = () =>
  screen
    .queryAllByRole('button', { name: /^Slide to / })
    .map((node) => node.props.accessibilityLabel as string);

const activate = (name: string) =>
  fireEvent(screen.getByRole('button', { name }), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });

async function showCheckedIn(radio: CheckInRadio) {
  await render(
    <CheckInRadioContext.Provider value={radio}>
      <CheckInScreen />
    </CheckInRadioContext.Provider>,
  );
  await screen.findByText(CHECKED_IN);
}

describe('Check In while checked in (UI review 2026-12-04): one slide at a time', () => {
  it('names the real stand, opens on it and offers only Check out', async () => {
    const radio = checkedInRadio('club', { mode: CheckInMode.Stand, standId: 1 });
    await showCheckedIn(radio);
    expect(screen.getByRole('header', { name: `${CHECKED_IN} Oak Ridge` })).toBeTruthy();
    expect(screen.queryByText('Club stand')).toBeNull();
    expect(screen.getByRole('radio', { name: /^At a stand/ })).toBeSelected();
    expect(await screen.findByRole('radio', { name: /^Oak Ridge/ })).toBeSelected();
    expect(slides()).toEqual([SLIDE_TO_CHECK_OUT]);
    await activate(SLIDE_TO_CHECK_OUT);
    expect(radio.checkIns.checkOut).toHaveBeenCalledTimes(1);
    expect(radio.checkIns.checkIn).not.toHaveBeenCalled();
  });

  it('offers only Change mode once another stand is picked, and sends that check-in', async () => {
    const radio = checkedInRadio('club', { mode: CheckInMode.Stand, standId: 1 });
    await showCheckedIn(radio);
    // The map sheet's row opens this under the same words (one shared CHANGE_MODE).
    expect(screen.getByText(CHANGE_MODE)).toBeTruthy();
    await fireEvent.press(await screen.findByRole('radio', { name: /^Pond Box/ }));
    expect(slides()).toEqual([slideLabel(true, 'Pond Box')]);
    await activate(slideLabel(true, 'Pond Box'));
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Stand, standId: 2 }),
    );
    expect(radio.checkIns.checkOut).not.toHaveBeenCalled();
    // Back on the stand you are at: Check out again.
    await fireEvent.press(screen.getByRole('radio', { name: /^Oak Ridge/ }));
    expect(slides()).toEqual([SLIDE_TO_CHECK_OUT]);
  });

  it('keeps Check out while a new mode is not complete; Pick a stand is in the list header', async () => {
    const radio = checkedInRadio('club', { mode: CheckInMode.Moving });
    await showCheckedIn(radio);
    expect(slides()).toEqual([SLIDE_TO_CHECK_OUT]);
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    await screen.findByText('0.2 mi');
    expect(slides()).toEqual([SLIDE_TO_CHECK_OUT]);
    // The hint is beside the list's heading, once.
    expect(screen.getAllByText('Pick a stand')).toHaveLength(1);
    // Right here, once the phone knows where it is: a new check-in, so Change mode.
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    expect(slides()).toEqual([slideLabel(true, null)]);
  });

  it('says Not at a stand on the move or at a spot, with where', async () => {
    await showCheckedIn(checkedInRadio('party', { mode: CheckInMode.Moving }));
    expect(
      screen.getByRole('header', { name: `${CHECKED_IN} ${NOT_AT_A_STAND} On the move` }),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^On the move/ })).toBeSelected();
    expect(slides()).toEqual([SLIDE_TO_CHECK_OUT]);
  });

  it('shows Pick a stand once before checking in, beside the list and not under the slide', async () => {
    await show(checkInRadio('club'));
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    await screen.findByText('0.2 mi');
    expect(screen.getAllByText('Pick a stand')).toHaveLength(1);
    expect(slides()).toEqual(['Slide to check in']);
    expect(screen.getByRole('button', { name: 'Slide to check in' })).toBeDisabled();
  });
});

describe('slideLabel', () => {
  it('names the place, or says plainly what the slide does', () => {
    expect(slideLabel(false, 'Oak Ridge')).toBe('Slide to check in at Oak Ridge');
    expect(slideLabel(false, null)).toBe('Slide to check in');
    expect(slideLabel(true, 'Oak Ridge')).toBe(`Slide to ${CHANGE_MODE.toLowerCase()}`);
  });
});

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
    await show(radio);
    expect(screen.getByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeTruthy();
    await act(async () => privacy.setShowExact(true));
    expect(screen.queryByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeNull();
  });

  it('says nothing about zones under Exact, or for a free party', async () => {
    await show(withSharing('exact').radio);
    expect(screen.queryByText(ZONE_ONLY_CHECK_IN_NOTE)).toBeNull();
    expect(screen.queryByText(SHOW_EXACT_LOCATION)).toBeNull();
  });
});

describe('an occupied zone under Zone only (owner rule 2026-12-08): taken, as a stand is', () => {
  const [SAM, RUTH] = [...HUNTER_NAMES.keys()] as [number, number];
  // Sam shares zone only in Creek Bottom (Creek Stand, Oak Ridge and where the phone is).
  const samZoneOnly = { node: SAM, share: 'zone' as const, zoneId: CREEK_BOTTOM };

  async function showZoned(checkIns: readonly HeardCheckIn[] = [samZoneOnly]) {
    const { radio, hear } = zonedRadio(checkIns);
    const onMessage = jest.fn();
    await render(
      <CheckInRadioContext.Provider value={radio}>
        <CheckInScreen onMessage={onMessage} />
      </CheckInRadioContext.Provider>,
    );
    await screen.findByText(WHERE_ARE_YOU_HUNTING);
    return { radio, hear, onMessage };
  }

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
    const { radio, onMessage } = await showZoned([samZoneOnly, { ...samZoneOnly, node: RUTH }]);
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

  it('frees the zone when its hunter checks out, and On the move is never refused', async () => {
    const { radio, hear } = await showZoned();
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    await screen.findByText(zoneTakenTitle('Creek Bottom'));
    await act(() => hear([]));
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await act(() => hear([samZoneOnly]));
    await fireEvent.press(screen.getByRole('radio', { name: /^On the move/ }));
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await activate('Slide to check in');
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: CheckInMode.Moving }),
    );
  });

  it('changes nothing under Exact: a hunter sharing exact takes only their own stand', async () => {
    await showZoned([{ ...samZoneOnly, share: 'exact' as const }]);
    await fireEvent.press(screen.getByRole('radio', { name: /^Right here/ }));
    await screen.findByText(WHERE_ARE_YOU_HUNTING);
    expect(screen.queryByText(zoneTakenTitle('Creek Bottom'))).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: /^At a stand/ }));
    expect(await screen.findByRole('radio', { name: /^Oak Ridge/ })).toBeEnabled();
  });
});
