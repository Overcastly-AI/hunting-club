import type { SheetDetent } from '@huntclub/design';
import type { MapRef } from '@maplibre/maplibre-react-native';
import { useCallback, useState, type RefObject } from 'react';

import type { MapPanel } from './components/MapScreenSheets';
import type { Bounds } from './tiles';

/** The panels the dev-only screenshot mode can open. */
export type RequestedPanel = Extract<MapPanel, 'layers' | 'savedMaps' | 'askForHand' | 'harvest'>;

/**
 * The Map tab's sheets: the panel open over the map (one at a time), the bottom sheet's detent,
 * the pill's card, and Download this area (from Layers or the map's "Not saved" line: closing it
 * goes back there). A new requested panel or detent (the dev-only screenshot mode) applies during
 * render, with no effect round trip.
 */
export function useMapScreenSheets({
  requestedPanel,
  requestedDetent,
  mapRef,
}: {
  requestedPanel: RequestedPanel | null | undefined;
  requestedDetent: SheetDetent | undefined;
  /** The map, whose bounds Download this area saves. */
  mapRef: RefObject<MapRef | null>;
}) {
  const [panel, setPanel] = useState<MapPanel>(requestedPanel ?? null);
  const [detent, setDetent] = useState<SheetDetent>(requestedDetent ?? 'peek');
  const [lastRequest, setLastRequest] = useState({ requestedPanel, requestedDetent });
  if (
    requestedPanel !== lastRequest.requestedPanel ||
    requestedDetent !== lastRequest.requestedDetent
  ) {
    setLastRequest({ requestedPanel, requestedDetent });
    if (requestedPanel !== undefined) setPanel(requestedPanel);
    if (requestedDetent !== undefined) setDetent(requestedDetent);
  }
  const [cardOpen, setCardOpen] = useState(false);
  const [downloadBounds, setDownloadBounds] = useState<Bounds | null>(null);
  const [downloadFrom, setDownloadFrom] = useState<'layers' | null>('layers');
  const openDownload = useCallback(
    async (from: 'layers' | null) => {
      const bounds = await mapRef.current?.getBounds();
      setDownloadBounds(bounds ?? null);
      setDownloadFrom(from);
      setPanel('download');
    },
    [mapRef],
  );
  return {
    panel,
    setPanel,
    detent,
    setDetent,
    cardOpen,
    setCardOpen,
    downloadBounds,
    downloadFrom,
    openDownload,
  };
}
