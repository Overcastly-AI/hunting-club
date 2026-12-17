// The Map layers sheet's Offline and Needs signal badges on each of the five basemaps (Overcastly
// Design audit, P0: Needs signal showed on 4 of 5 basemaps in the normal, online state). Needs
// signal applies only while the phone has no signal (the tile host does not answer); a basemap
// saved on the phone says Offline whatever the signal. Same on iOS and Android.
import { MAP_STYLES, NEEDS_SIGNAL_BADGE, OFFLINE_BADGE, TILE_SERVICES } from '@huntclub/shared';
import { useTileHost } from '@huntclub/shared/useTileHost';
import { render, screen, within } from '@testing-library/react-native';
import { Platform } from 'react-native';

import type { LocalClubMapPack } from '../../club/mapPacks';
import { LayersSheet } from '../components/LayersSheet';
import type { MapPack } from '../mapPacks';
import {
  layersSheetChoices,
  layersSheetSaving,
  localClubPackFixture,
  mapPackFixture,
} from '../../test-utils/mapFixtures';

const tileHost = jest.mocked(useTileHost);

/** A finished download of the plain aerial: the Aerial basemap works with no signal. */
const AERIAL_SAVED: MapPack = {
  ...mapPackFixture('aerial', 'complete'),
  source: TILE_SERVICES.aerial.source,
};

async function badges(
  signal: boolean | null,
  packs: readonly MapPack[],
  clubPacks: readonly LocalClubMapPack[] = [],
) {
  tileHost.mockReturnValue({ missing: [], signal });
  await render(
    <LayersSheet
      visible
      {...layersSheetChoices()}
      packs={packs}
      clubPacks={clubPacks}
      progress={{}}
      saving={layersSheetSaving()}
      onClose={jest.fn()}
    />,
  );
  return Object.fromEntries(
    MAP_STYLES.map((style) => {
      const thumb = screen.getByRole('button', { name: style.label });
      const badge = within(thumb).queryByLabelText(/^(Offline|Needs signal)$/, {
        includeHiddenElements: true,
      });
      return [style.label, badge ? (badge.props.accessibilityLabel as string) : null];
    }),
  );
}

/** A club map pack of the aerial's tiles (the default basemap's), saved here. */
const CLUB_PACK = localClubPackFixture({ source: TILE_SERVICES.aerial.source });

const every = (label: string | null) =>
  Object.fromEntries(MAP_STYLES.map((style) => [style.label, label]));

/** Aerial saved, the four others as given. */
const aerialSavedAnd = (others: string | null) => ({
  ...every(others),
  [MAP_STYLES.find((s) => s.id === 'aerial')!.label]: OFFLINE_BADGE.label,
});

/**
 * The Contours and Public land rows' badges on Hybrid, with the club pack (of the aerial's tiles
 * unless `source` says) saved with `extracts`.
 */
async function overlayBadges(extracts: LocalClubMapPack['extracts'], source = CLUB_PACK.source) {
  await render(
    <LayersSheet
      visible
      {...layersSheetChoices()}
      packs={[]}
      clubPacks={[{ ...CLUB_PACK, source, extracts }]}
      progress={{}}
      saving={layersSheetSaving()}
      onClose={jest.fn()}
    />,
  );
  return (['contours', 'publicLand'] as const).map((id) => {
    const line = screen.getByTestId(`layer-second-line-${id}`, { includeHiddenElements: true });
    const badge = within(line).queryByLabelText(/^(Offline|Needs signal)$/, {
      includeHiddenElements: true,
    });
    return badge ? (badge.props.accessibilityLabel as string) : null;
  });
}

const PLATFORMS = ['ios', 'android'] as const;
const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
  tileHost.mockClear();
});

describe.each(PLATFORMS)('on %s', (os) => {
  beforeEach(() => {
    Platform.OS = os;
  });

  it('with signal: no basemap says Needs signal; a saved one says Offline', async () => {
    expect(await badges(true, [])).toEqual(every(null));
    expect(await badges(true, [AERIAL_SAVED])).toEqual(aerialSavedAnd(null));
  });

  it('before the tile host has answered: no Needs signal yet', async () => {
    expect(await badges(null, [AERIAL_SAVED])).toEqual(aerialSavedAnd(null));
  });

  it('with no signal: each basemap not saved says Needs signal, the saved one Offline', async () => {
    expect(await badges(false, [])).toEqual(every(NEEDS_SIGNAL_BADGE.label));
    expect(await badges(false, [AERIAL_SAVED])).toEqual(aerialSavedAnd(NEEDS_SIGNAL_BADGE.label));
  });

  it('asks the tile host only while the sheet is open', async () => {
    tileHost.mockReturnValue({ missing: [], signal: true });
    await render(
      <LayersSheet
        visible={false}
        {...layersSheetChoices()}
        packs={[]}
        progress={{}}
        saving={layersSheetSaving()}
        onClose={jest.fn()}
      />,
    );
    expect(tileHost).toHaveBeenLastCalledWith(false);
  });
});

describe.each(PLATFORMS)('club pack extracts on %s', (os) => {
  beforeEach(() => {
    Platform.OS = os;
  });

  it("with no signal: Contours and Public land say Offline with the club pack's extracts", async () => {
    tileHost.mockReturnValue({ missing: [], signal: false });
    expect(await overlayBadges(['contours', 'publicLand'])).toEqual([
      OFFLINE_BADGE.label,
      OFFLINE_BADGE.label,
    ]);
    // A pack built where the public land archive does not reach: that row still needs signal.
    expect(await overlayBadges(['contours'])).toEqual([
      OFFLINE_BADGE.label,
      NEEDS_SIGNAL_BADGE.label,
    ]);
  });

  it("on Hybrid, a Topo-only pack's extracts say Offline, as the map draws them", async () => {
    tileHost.mockReturnValue({ missing: [], signal: false });
    const topo = TILE_SERVICES.topo.source;
    expect(await overlayBadges(['contours', 'publicLand'], topo)).toEqual([
      OFFLINE_BADGE.label,
      OFFLINE_BADGE.label,
    ]);
    // Saved on this phone lists the basemap's own club maps: none for Hybrid.
    expect(screen.getByText('None yet')).toBeTruthy();
    // Hybrid's own tiles are not in it: they still need signal.
    expect(await badges(false, [], [{ ...CLUB_PACK, source: topo }])).toEqual(
      every(NEEDS_SIGNAL_BADGE.label),
    );
  });

  it('with no club pack: Contours and Public land need signal', async () => {
    tileHost.mockReturnValue({ missing: [], signal: false });
    expect(await badges(false, [])).toEqual(every(NEEDS_SIGNAL_BADGE.label));
    expect(await overlayBadges([])).toEqual([NEEDS_SIGNAL_BADGE.label, NEEDS_SIGNAL_BADGE.label]);
  });
});
