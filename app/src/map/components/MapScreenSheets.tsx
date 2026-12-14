import type { SheetDetent } from '@huntclub/design';
import { savedServicesDrawn, type LayerChoices, type OverlayId } from '@huntclub/shared';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import { useLocationSharing, type useCheckInState } from '../../checkin/CheckInRadio';
import { clubPlaceNames } from '../../checkin/placement';
import { CheckOutSheet } from '../../checkin/CheckOutSheet';
import { CHECK_IN_ROUTE } from '../../checkin/routes';
import type { PlanProperty } from '../../club/store';
import { HarvestSheet } from '../../harvest/HarvestSheet';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { HeardHelpSheet } from '../../safety/components/HeardHelpSheet';
import { placeOf, zoneOnlyWords } from '../place';
import type { Bounds } from '../tiles';
import type { MapData } from '../types';
import type { useMapPacks } from '../useMapPacks';
import type { MapScreenLayout } from '../useMapScreenLayout';
import { DownloadAreaSheet } from './DownloadAreaSheet';
import { LayersSheet } from './LayersSheet';
import { MapBottomSheet, type MapBottomSheetCommon } from './MapBottomSheet';
import { StandPickerSheet } from './StandPickerSheet';

/** `savedMaps` is Layers open on its Saved on this phone page. */
export type MapPanel =
  'layers' | 'savedMaps' | 'download' | 'checkOut' | 'askForHand' | 'heardHelp' | 'harvest' | null;

type CheckIn = ReturnType<typeof useCheckInState>;

type BottomSheetProps = {
  checkIn: CheckIn;
  layout: MapScreenLayout;
  detent: SheetDetent;
  setDetent: (detent: SheetDetent) => void;
  setPanel: (panel: MapPanel) => void;
  title: string;
  reduceMotion: boolean;
  nearestStand: MapBottomSheetCommon['nearestStand'];
  groundProperties: readonly PlanProperty[] | undefined;
  data: Pick<MapData, 'hunters' | 'zoneOnly'>;
  onShowStand: MapBottomSheetCommon['onShowStand'];
  onShowHunter: MapBottomSheetCommon['onShowHunter'];
  now: number;
};

/**
 * The Map tab's one bottom sheet: checked in (where, Check Out) or not (Check In). Ask for a Hand
 * and Log a harvest open their panels; a stand or a hunter in it shows on the map.
 */
export function MapScreenBottomSheet(props: BottomSheetProps) {
  const {
    checkIn: { current, radio },
    setPanel,
    groundProperties,
  } = props;
  const names = clubPlaceNames(radio?.club);
  const sharing = useLocationSharing(radio);
  const common = commonSheetProps(props);
  return current && radio ? (
    <MapBottomSheet
      {...common}
      state="checkedIn"
      place={placeOf(current.placement, names)}
      checkedInAt={current.checkedInAt}
      {...(sharing?.share === 'zone'
        ? {
            clubSees: zoneOnlyWords(current.where ?? {}, {
              ...names,
              property: (id) => groundProperties?.find((p) => p.meshId === id)?.name,
              propertyCount: groundProperties?.length ?? 0,
            }),
          }
        : {})}
      policyWidened={sharing?.policyWaiting ?? false}
      onCheckOut={() => setPanel('checkOut')}
      onChangeMode={() => router.navigate(CHECK_IN_ROUTE)}
    />
  ) : (
    <MapBottomSheet
      {...common}
      state="notCheckedIn"
      onCheckIn={() => router.navigate(CHECK_IN_ROUTE)}
    />
  );
}

/** What the sheet shows checked in or not: its place on screen, its peek and what's in it. */
function commonSheetProps({
  checkIn: { radio },
  layout,
  detent,
  setDetent,
  setPanel,
  title,
  reduceMotion,
  nearestStand,
  data,
  onShowStand,
  onShowHunter,
  now,
}: BottomSheetProps): MapBottomSheetCommon {
  return {
    mapTop: layout.mapTop,
    mapHeight: layout.mapHeight,
    mapLeft: layout.insets.left,
    mapWidth: layout.sheetMap.width,
    title,
    detent,
    onDetent: setDetent,
    ...layout.peek,
    reduceMotion,
    audience: radio?.audience ?? 'party',
    onAskForHand: () => setPanel('askForHand'),
    onLogHarvest: () => setPanel('harvest'),
    nearestStand,
    onShowStand,
    hunters: data.hunters,
    zoneOnly: data.zoneOnly ?? [],
    onShowHunter,
    now,
  };
}

type PanelsProps = {
  panel: MapPanel;
  setPanel: (panel: MapPanel) => void;
  openStands: MapData['openStands'];
  /** Stands close together that a tap landed on: the picker asks which. */
  pickingStands: readonly string[] | null;
  pickStand: (id: string) => void;
  closePicker: () => void;
  choices: LayerChoices;
  onChoicesChange: (choices: LayerChoices) => void;
  onShowLegend: (id: OverlayId) => void;
  hasZones: boolean;
  /** The areas downloaded here (useMapPacks): Layers' Saved on this phone, and Download's start. */
  mapPacks: ReturnType<typeof useMapPacks>;
  clubPacks: ComponentProps<typeof LayersSheet>['clubPacks'];
  onDownload: () => void;
  radio: CheckIn['radio'];
  me: ComponentProps<typeof HeardHelpSheet>['me'];
  onShowOnMap: ComponentProps<typeof HeardHelpSheet>['onShowOnMap'];
  downloadBounds: Bounds | null;
  /** Where closing Download this area goes back to (Layers, or the map). */
  downloadFrom: 'layers' | null;
};

/** The Map tab's panels over the sheet: Which stand?, Layers and the rest, one at a time. */
export function MapScreenPanels(props: PanelsProps) {
  const { panel, setPanel, pickingStands, choices, mapPacks } = props;
  const close = () => setPanel(null);
  return (
    <>
      <StandPickerSheet
        stands={(pickingStands ?? []).flatMap((id) =>
          props.openStands.filter((stand) => stand.id === id),
        )}
        visible={pickingStands !== null}
        onSelect={props.pickStand}
        onClose={props.closePicker}
      />
      <LayersSheet
        visible={panel === 'layers' || panel === 'savedMaps'}
        openSaved={panel === 'savedMaps'}
        choices={choices}
        onChoicesChange={props.onChoicesChange}
        onShowLegend={props.onShowLegend}
        {...(props.hasZones ? {} : { hidden: ['areas'] as const })}
        packs={mapPacks.packs}
        clubPacks={props.clubPacks}
        progress={mapPacks.progress}
        saving={{
          onDownload: props.onDownload,
          onDelete: (id) => void mapPacks.remove(id),
          onRetry: mapPacks.retry,
        }}
        onClose={close}
      />
      <CheckOutSheet radio={props.radio} visible={panel === 'checkOut'} onClose={close} />
      <AskForHandSheet visible={panel === 'askForHand'} onClose={close} />
      <HeardHelpSheet
        visible={panel === 'heardHelp'}
        me={props.me}
        onShowOnMap={props.onShowOnMap}
        onClose={close}
      />
      <HarvestSheet visible={panel === 'harvest'} onClose={close} />
      <DownloadAreaSheet
        visible={panel === 'download'}
        bounds={props.downloadBounds}
        overlays={savedServicesDrawn(choices)}
        onStart={mapPacks.start}
        onClose={() => setPanel(props.downloadFrom)}
      />
    </>
  );
}
