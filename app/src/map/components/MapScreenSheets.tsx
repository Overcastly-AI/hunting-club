import { savedServicesDrawn, type LayerChoices, type OverlayId } from '@huntclub/shared';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import type { useCheckInState, useLocationSharing } from '../../checkin/CheckInRadio';
import { CheckOutSheet } from '../../checkin/CheckOutSheet';
import { CHECK_IN_ROUTE } from '../../checkin/routes';
import type { PlanProperty } from '../../club/store';
import { HarvestSheet } from '../../harvest/HarvestSheet';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { HeardHelpSheet } from '../../safety/components/HeardHelpSheet';
import { placeOf, zoneOnlyWords, type PlaceNames } from '../place';
import type { Bounds } from '../tiles';
import type { MapData } from '../types';
import type { useMapPacks } from '../useMapPacks';
import { DownloadAreaSheet } from './DownloadAreaSheet';
import { LayersSheet } from './LayersSheet';
import { MapBottomSheet, type MapBottomSheetCommon } from './MapBottomSheet';
import { StandPickerSheet } from './StandPickerSheet';

/** `savedMaps` is Layers open on its Saved on this phone page. */
export type MapPanel =
  'layers' | 'savedMaps' | 'download' | 'checkOut' | 'askForHand' | 'heardHelp' | 'harvest' | null;

type CheckIn = ReturnType<typeof useCheckInState>;

/** The Map tab's one bottom sheet: checked in (where, Check Out) or not (Check In). */
export function MapScreenBottomSheet({
  common,
  current,
  radio,
  names,
  sharing,
  groundProperties,
  onCheckOut,
}: {
  common: MapBottomSheetCommon;
  current: CheckIn['current'];
  radio: CheckIn['radio'];
  names: PlaceNames;
  sharing: ReturnType<typeof useLocationSharing>;
  groundProperties: readonly PlanProperty[] | undefined;
  onCheckOut: () => void;
}) {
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
      onCheckOut={onCheckOut}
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

type Packs = ReturnType<typeof useMapPacks>;

/** The Map tab's panels over the sheet: Which stand?, Layers and the rest, one at a time. */
export function MapScreenPanels(props: {
  panel: MapPanel;
  setPanel: (panel: MapPanel) => void;
  openStands: MapData['openStands'];
  /** Stands close together that a tap landed on: the picker asks which. */
  pickingStands: readonly string[] | null;
  onPickStand: (id: string) => void;
  onClosePicker: () => void;
  choices: LayerChoices;
  onChoicesChange: (choices: LayerChoices) => void;
  onShowLegend: (id: OverlayId) => void;
  hasZones: boolean;
  packs: Packs['packs'];
  clubPacks: ComponentProps<typeof LayersSheet>['clubPacks'];
  progress: Packs['progress'];
  onDownload: () => void;
  onDelete: Packs['remove'];
  onRetry: Packs['retry'];
  radio: CheckIn['radio'];
  me: ComponentProps<typeof HeardHelpSheet>['me'];
  onShowOnMap: ComponentProps<typeof HeardHelpSheet>['onShowOnMap'];
  downloadBounds: Bounds | null;
  onStart: Packs['start'];
  /** Where closing Download this area goes back to (Layers, or the map). */
  downloadFrom: 'layers' | null;
}) {
  const { panel, setPanel, pickingStands, choices } = props;
  const close = () => setPanel(null);
  return (
    <>
      <StandPickerSheet
        stands={(pickingStands ?? []).flatMap((id) =>
          props.openStands.filter((stand) => stand.id === id),
        )}
        visible={pickingStands !== null}
        onSelect={props.onPickStand}
        onClose={props.onClosePicker}
      />
      <LayersSheet
        visible={panel === 'layers' || panel === 'savedMaps'}
        openSaved={panel === 'savedMaps'}
        choices={choices}
        onChoicesChange={props.onChoicesChange}
        onShowLegend={props.onShowLegend}
        {...(props.hasZones ? {} : { hidden: ['areas'] as const })}
        packs={props.packs}
        clubPacks={props.clubPacks}
        progress={props.progress}
        saving={{
          onDownload: props.onDownload,
          onDelete: (id) => void props.onDelete(id),
          onRetry: props.onRetry,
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
        onStart={props.onStart}
        onClose={() => setPanel(props.downloadFrom)}
      />
    </>
  );
}
