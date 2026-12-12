import { SharedShapeKind, type LatLon } from '@huntclub/mesh';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import { useContext, useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

import { PanelStatus, PanelTools, PillButton, type Panel } from '../club/edit/ShapeTools';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { DetentSheet } from '../map/components/DetentSheet';
import { CENTER_ON_ME_ZOOM } from '../map/geo';
import { useYourLocation } from '../map/useYourLocation';
import { ChatRadioContext, nameOf } from './ChatRadio';
import {
  ShareShapeChrome,
  ShareShapeMap,
  shareShapePanel,
  useShareShapeOpening,
  useShareShapeStyles,
} from './ShareShapeParts';
import { shapeCopy } from './shapes';
import { shapeSender, useShapeDraft, type ShapeDraft } from './useShareShapeDraft';
import { useShareShapeFrame, type ShareShapeFrame } from './useShareShapeFrame';

type Props = {
  peer: number;
  kind: SharedShapeKind;
  /** Put the pin where the phone is as the screen opens ("Pin where I am"). */
  here?: boolean;
  onClose: () => void;
  now?: () => number;
};

/**
 * Drops a pin, or draws a line or an area, for one hunter in a direct message (docs/SPEC.md
 * "Shapes in direct messages"). The club map editor's drawing mode, reused: the pill with
 * Cancel and Send, the cross, the sheet's draw bar (Add corner, Move corner to the cross, Undo,
 * Remove corner, Close shape) and corners that drag. A line or an area takes as many points as
 * one radio message carries (SHARED_SHAPE_LIMITS), shown as "3 of 35 points"; past that the map
 * takes no more. The shape is drawn in the shared-shape colour, never as a club area, and Send
 * puts it in the conversation (queued by the radio like a direct text). Offline, no account, and
 * the same on iOS and Android.
 */
export function ShareShapeScreen({ peer, kind, here, onClose, now = Date.now }: Props) {
  const styles = useShareShapeStyles();
  const reduceMotion = useReduceMotion();
  const radio = useContext(ChatRadioContext);
  const { position: you, accuracy, locate } = useYourLocation();
  const cameraRef = useRef<CameraRef>(null);
  const name = radio ? nameOf(radio, peer) : `!${peer.toString(16)}`;
  const draft = useShapeDraft(kind);
  const frame = useShareShapeFrame();
  const look = useShareShapeOpening(you);
  const { goTo, findMe } = useLocateOnOpen(locate, cameraRef, draft, draft.isPin && !!here);
  const send = shapeSender(draft, { kind, peer, radio, now, onClose, setDetent: frame.setDetent });
  const panel = shareShapePanel(kind, draft, {
    atCross: frame.atCross,
    hasRadio: radio !== null,
    onFocusLabel: () => frame.setDetent('full'),
    findMe,
  });
  const title = shapeCopy.title(kind, name);
  return (
    <View
      style={styles.root}
      testID="share-shape"
      onLayout={(e: LayoutChangeEvent) => frame.setSize(e.nativeEvent.layout)}
    >
      <ShareShapeMap {...{ kind, draft, frame, cameraRef, you, accuracy, look }} />
      <ShareShapeChrome frame={frame} title={title} locate={locate} onFound={goTo}>
        <PillButton label={shapeCopy.cancel} onPress={onClose} />
        <PillButton label={shapeCopy.send} onPress={send} disabled={!radio} primary />
      </ShareShapeChrome>
      <ShareShapeSheet frame={frame} title={title} panel={panel} reduceMotion={reduceMotion} />
    </View>
  );
}

/** The editor sheet: the panel's status and tools at its peek, its body above. */
function ShareShapeSheet({
  frame,
  title,
  panel,
  reduceMotion,
}: {
  frame: ShareShapeFrame;
  title: string;
  panel: Panel;
  reduceMotion: boolean;
}) {
  return (
    <DetentSheet
      testID="share-shape-sheet"
      surface="editor"
      mapTop={frame.mapTop}
      mapHeight={frame.sheetMap.height}
      mapLeft={frame.insets.left}
      mapWidth={frame.sheetMap.width}
      title={title}
      detent={frame.detent}
      onDetent={frame.setDetent}
      {...frame.measured}
      reduceMotion={reduceMotion}
      status={<PanelStatus text={panel.status} />}
      statusSpoken={panel.status}
      actions={<PanelTools>{panel.actions}</PanelTools>}
    >
      {panel.body}
    </DetentSheet>
  );
}

/**
 * Finds the phone as the screen opens and flies there (and for "Pin where I am" puts the pin
 * there); Use my location does the same at a tap.
 */
function useLocateOnOpen(
  locate: () => Promise<LatLon | null>,
  cameraRef: RefObject<CameraRef | null>,
  { setPin, setError }: Pick<ShapeDraft, 'setPin' | 'setError'>,
  pinOnOpen: boolean,
) {
  // Then flies to where the phone is once it is found (and for "Pin where I am" puts the pin there).
  const goTo = (at: LatLon) =>
    cameraRef.current?.flyTo({ center: [at.lon, at.lat], zoom: CENTER_ON_ME_ZOOM });
  const located = (at: LatLon | null, placePin: boolean) => {
    if (at) goTo(at);
    if (!placePin) return;
    if (at) setPin(at);
    else setError(shapeCopy.noLocation);
  };
  const findMe = () => void locate().then((at) => located(at, true));
  const firstFix = useEffectEvent((at: LatLon | null) => located(at, pinOnOpen));
  useEffect(() => {
    void locate().then(firstFix);
  }, [locate]);
  return { goTo, findMe };
}
