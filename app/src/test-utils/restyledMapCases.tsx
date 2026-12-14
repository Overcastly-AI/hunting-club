/** The restyled map screens and pieces, each brought to the state the restyled tests audit. */
import {
  conditionsReadout,
  DEFAULT_LAYER_CHOICES,
  LEGEND_WORDS,
  mapLegends,
  OVERLAY_LAYERS,
  switchOverlay,
  ASK_FOR_A_HAND,
} from '@huntclub/shared';

import { ChatRadioContext } from '../chat/ChatRadio';
import { ChatScreen } from '../chat/ChatScreen';
import { ShapeBubble } from '../chat/components';
import { shapeCopy } from '../chat/shapes';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { WHERE_ARE_YOU_HUNTING } from '../checkin/CheckInHeader';
import { CheckInScreen } from '../checkin/CheckInScreen';
import { CHANGE_MODE } from '../checkin/modes';
import { MapBottomSheet } from '../map/components/MapBottomSheet';
import { MapLegend } from '../map/components/MapLegend';
import { ShapeOverlayBanner } from '../map/components/ShapeOverlayBanner';
import { COMPASS_WORDS, MapCompass } from '../map/components/MapCompass';
import { CONTROL_LABELS, MapControls } from '../map/components/MapControls';
import { HunterMarker } from '../map/components/HunterMarker';
import { MapPill } from '../map/components/MapPill';
import { PARTY_LINK } from '../map/components/MapPillCard';
import { PHONE_WARNINGS_FIXTURE } from './phoneWarnings';
import { OpenStandMarker } from '../map/components/OpenStandMarker';
import { radioCopy } from '../radio/copy';
import { CHAT_DALE, DALE_ROUTE_ITEM, fakeChatRadio } from './chatFixtures';
import { checkInRadio } from './checkInFixtures';
import {
  NOW,
  UNTIL_SUNSET_FIXTURE,
  hunterFixture,
  openStandFixture,
  sheetFixture,
} from './mapFixtures';
import { NEAR } from './mapChrome';
import type { Case } from './restyledCase';

/** Public land on, its legend chip folded or open (the Map tab's, as the shot shows it). */
const PUBLIC_LAND = OVERLAY_LAYERS.publicLand.label;
const publicLandLegend = (open: boolean) => (
  <MapLegend
    legends={mapLegends(
      switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true),
      [],
      open ? ['publicLand'] : [],
    )}
    onToggle={jest.fn()}
    onHide={jest.fn()}
  />
);

/** The map's restyled pieces, the chat and Check In for a club. */
export const MAP_CASES: Record<string, Case> = {
  'map controls (Layers and Reset the map)': {
    ui: () => <MapControls onLayers={jest.fn()} onReset={jest.fn()} />,
    ready: undefined,
    buttons: [CONTROL_LABELS.layers, CONTROL_LABELS.reset],
  },
  'map compass, turned': {
    ui: () => <MapCompass bearing={30} onPress={jest.fn()} />,
    ready: undefined,
    buttons: [COMPASS_WORDS.label],
  },
  'map bottom sheet, checked in, half open': {
    ui: () => (
      <MapBottomSheet
        {...sheetFixture({
          detent: 'half',
          hunters: [hunterFixture(2)],
          nearestStand: {
            stand: { meshId: 1, name: 'Ridge Ladder', position: NEAR },
            distance: null,
          },
        })}
        state="checkedIn"
        place={{ kind: 'moving' }}
        checkedInAt={0}
        now={60_000}
        onCheckOut={jest.fn()}
        onChangeMode={jest.fn()}
      />
    ),
    ready: 'Check Out',
    buttons: [
      ASK_FOR_A_HAND,
      'Check Out',
      CHANGE_MODE,
      'Log a harvest. Private',
      'Nearest stand: Ridge Ladder',
    ],
  },
  'map bottom sheet, not checked in (no stand needed)': {
    ui: () => (
      <MapBottomSheet
        {...sheetFixture({ audience: 'club' })}
        state="notCheckedIn"
        onCheckIn={jest.fn()}
      />
    ),
    ready: 'Check In',
    buttons: ['Check In', ASK_FOR_A_HAND],
  },
  'map pill, mesh heard, card open with the full readout': {
    ui: () => (
      <MapPill
        groupLabel="Pine Ridge Hunt Club"
        mesh={{ radioConnected: true, radioCount: 3, lastHeardAt: NOW - 12_000 }}
        now={NOW}
        next={UNTIL_SUNSET_FIXTURE!}
        readout={conditionsReadout({
          place: { lat: 46, lon: -94 },
          now: NOW,
          windMph: 6,
          windFromDeg: 315,
          temperatureF: 34,
        })}
        weatherUpdated={{ short: 'Updated 3 hr ago', spoken: 'forecast updated 3 hours ago' }}
        overdueAt={{ short: '5:08 PM', spoken: '5:08 PM' }}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Pine Ridge Hunt Club',
    buttons: [
      `Pine Ridge Hunt Club. ${UNTIL_SUNSET_FIXTURE!.spoken}. Mesh: 3 radios, heard 12s ago`,
      PARTY_LINK,
    ],
  },
  'map pill, no radio link, a phone warning on its card': {
    ui: () => (
      <MapPill
        groupLabel="Party"
        mesh={{ radioConnected: false, radioCount: 0, lastHeardAt: null }}
        now={NOW}
        next={UNTIL_SUNSET_FIXTURE!}
        readout={conditionsReadout({ place: null, now: NOW })}
        warnings={PHONE_WARNINGS_FIXTURE}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Party',
    buttons: PHONE_WARNINGS_FIXTURE.map((w) => w.action.label),
  },
  'map pill, mesh gone quiet, nothing known': {
    ui: () => (
      <MapPill
        groupLabel="Party"
        mesh={{ radioConnected: true, radioCount: 2, lastHeardAt: NOW - 15 * 60_000 }}
        now={NOW}
        next={{ short: 'Sunset —', spoken: 'Sunset not known' }}
        readout={conditionsReadout({ place: null, now: NOW })}
        open
        onToggle={jest.fn()}
        onParty={jest.fn()}
        onPairRadio={jest.fn()}
      />
    ),
    ready: 'Party',
    buttons: ['Party. Sunset not known. No radios heard for 15 min', PARTY_LINK],
  },
  'hunter and stand markers, fresh, stale and faded': {
    ui: () => (
      <>
        <HunterMarker hunter={hunterFixture(0)} now={NOW} />
        <HunterMarker hunter={hunterFixture(5, { id: 'b', displayName: 'Ray T.' })} now={NOW} />
        <HunterMarker hunter={hunterFixture(30, { id: 'c', displayName: 'June H.' })} now={NOW} />
        <OpenStandMarker stand={openStandFixture} />
      </>
    ),
    ready: 'Ridge Stand',
    onMap: true,
  },
  'check in, a club with stands': {
    ui: () => (
      <CheckInRadioContext.Provider value={checkInRadio('club')}>
        <CheckInScreen />
      </CheckInRadioContext.Provider>
    ),
    ready: WHERE_ARE_YOU_HUNTING,
    buttons: ['Slide to check in'],
  },
  'chat with no radio': {
    ui: () => <ChatScreen />,
    ready: radioCopy.needsRadio.chat,
    buttons: [radioCopy.pair.title],
  },
  'chat with Dale, the Share on map menu open': {
    ui: () => (
      <ChatRadioContext.Provider value={fakeChatRadio()}>
        <ChatScreen opening={{ peer: CHAT_DALE, attaching: true }} />
      </ChatRadioContext.Provider>
    ),
    ready: shapeCopy.pinHere,
    buttons: [shapeCopy.pinHere, shapeCopy.pinOnMap, shapeCopy.line, shapeCopy.area],
  },
  "chat, Dale's shared line": {
    ui: () => <ShapeBubble item={DALE_ROUTE_ITEM} onShow={jest.fn()} />,
    ready: DALE_ROUTE_ITEM.shape.label!,
    buttons: [`${shapeCopy.showOnMap}: ${DALE_ROUTE_ITEM.shape.label}`],
  },
  'map, From chat with Dale': {
    ui: () => <ShapeOverlayBanner name="Dale" onHide={jest.fn()} style={undefined} />,
    ready: shapeCopy.overlay('Dale'),
    onMap: true,
    buttons: [shapeCopy.hideSpoken('Dale')],
  },
  'map legend, public land folded': {
    ui: () => publicLandLegend(false),
    ready: PUBLIC_LAND,
    onMap: true,
  },
  'map legend, public land open': {
    ui: () => publicLandLegend(true),
    ready: PUBLIC_LAND,
    onMap: true,
    buttons: [LEGEND_WORDS.hide(PUBLIC_LAND)],
  },
};
