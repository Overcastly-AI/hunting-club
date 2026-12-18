// The club map editor: a member never edits, a change the club refuses, a zone saved before
// the rule, the open map, and accessibility in every mode.
import {
  DRAW_TOOLS,
  EDIT_MENU,
  EDIT_PILL,
  propertyLinePolygon,
  fixThisZoneNote,
} from '@huntclub/shared';
import { sheetLayout, uiThemes, PILL_BOTTOM } from '@huntclub/design';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import { a11yProblems, setLargeText } from '../../../test-utils/a11yAudit';
import { clubWrapper } from '../../../test-utils/clubFixture';
import {
  zone,
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../../test-utils/joinLinks';
import { ClubSection } from '../../ClubSection';
import { NOT_KEPT, REFUSAL_DISMISS } from '../../refusals';
import { TONES } from '../../../ui/tones';
import { loadOutbox } from '../../outbox';
import { joinClubFromLink, syncClub } from '../../sync';
import { openMapCross } from '../ShapeTools';
import { editCopy } from '../copy';

import { fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import {
  fromMenu,
  NOW,
  openEditor,
  ON_HOME,
  PAID,
  PLOT,
  raiseSheet,
  SIZE,
  SQUARE,
  tapMap,
} from '../../../test-utils/clubMapEditor';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
}));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
jest.mock(
  '../../../map/useYourLocation',
  () => jest.requireActual('../../../test-utils/fakeYourLocation').fakeYourLocationModule,
);
fakeYourLocationHooks();

describe('who sees it', () => {
  it('shows a member no editor on the Club tab', async () => {
    const synced = fakeClubApi(PAID);
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(true), api: synced, secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: { displayName: 'Max', initials: 'MX' },
      now: NOW,
    });
    await syncClub(db, synced, CLUB_ID, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText('Oak Ridge')).toBeTruthy();
    expect(screen.queryByText(editCopy.entry)).toBeNull();
  });
});

/** A saved property's row in the resting sheet ("Oak Ridge · 3 acres"), which opens it. */
describe('a change the club refuses', () => {
  const REFUSED = 'Property “Oak Ridge” not saved';
  it('says what did not save and why, in the warning note with OK, not as saved', async () => {
    const { cloud, db } = await openEditor('admin', { demoted: true });
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    const title = await screen.findByText(REFUSED);
    expect(cloud.createProperty).toHaveBeenCalledTimes(1);
    expect(screen.getByText(`Only club admins can change the property. ${NOT_KEPT}`)).toBeTruthy();
    expect(screen.queryByText(editCopy.saved('property'))).toBeNull();
    expect(screen.queryByText(editCopy.saved('property'))).toBeNull();
    // In the theme's warning tone (never red), spoken when it appears.
    const { colors } = uiThemes.dark;
    expect(StyleSheet.flatten(title.props.style).color).toBe(colors[TONES.warning.color]);
    // Discarded, not queued to try again.
    expect(await loadOutbox(db, ['property'])).toEqual([]);
    await fireEvent.press(screen.getByLabelText(REFUSAL_DISMISS.spoken(REFUSED)));
    await waitFor(() => expect(screen.queryByText(REFUSED)).toBeNull());
  });
});

describe('zones', () => {
  it('flags a zone saved before the rule with Fix this zone, and keeps it', async () => {
    const OVER = zone(102, { name: 'Over', boundary: propertyLinePolygon(SQUARE) });
    await openEditor('admin', { ...ON_HOME, zones: [PLOT, OVER] });
    await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
    expect(
      screen.getByText(fixThisZoneNote({ problem: 'overlapsZone', name: 'Over' }), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Over'), { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('the open map (openMapInsets, as on the web)', () => {
  it('on a phone on its side puts the cross beside the side sheet, under the pill', () => {
    const map = { width: 734, height: 300 };
    const side = sheetLayout(map, 'peek', 'editor', true);
    const { x, y } = openMapCross(map, side, { top: 0, left: 0 });
    expect(x).toBeGreaterThan(side.rect.width);
    expect(y).toBeGreaterThan(PILL_BOTTOM);
    // Upright, above the sheet at its peek and its footer row.
    const upright = sheetLayout(SIZE, 'peek', 'editor', false);
    expect(openMapCross(SIZE, upright, { top: 0, left: 0 }).y).toBeLessThan(upright.rect.y);
  });
});

describe('accessibility', () => {
  it('keeps 48 px targets, spoken names and growing text at 200 % in every mode', async () => {
    setLargeText();
    const { view } = await openEditor('admin');
    await screen.findByLabelText(EDIT_MENU.open.name);
    expect(a11yProblems(view.container)).toEqual([]);
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addStand);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addZone);
    for (const corner of SQUARE) await tapMap(corner);
    await raiseSheet();
    expect(a11yProblems(view.container)).toEqual([]);
  });
});
