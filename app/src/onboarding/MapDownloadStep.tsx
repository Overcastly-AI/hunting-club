import { Download } from 'lucide-react-native';
import { useState } from 'react';
import { METRES_PER_MILE } from '@huntclub/shared';

import { Screen } from '../components/Screen';
import { DownloadAreaSheet } from '../map/components/DownloadAreaSheet';
import { boundsAroundPoint } from '../map/geo';
import type { DownloadRequest } from '../map/offline';
import type { Bounds } from '../map/tiles';
import { ensureLocationPermission } from '../permissions/location';
import { radioCopy } from '../radio/copy';
import { onboardingCopy } from './copy';
import { Alert, Button } from '../ui';

/** How far around the hunter the onboarding download reaches (a 4-mile square). */
export const ONBOARDING_MAP_RADIUS_M = 2 * METRES_PER_MILE;

type Props = {
  onNext: () => void;
  /** Starts an offline download (useMapPacks().start in the app). */
  onDownload: (request: DownloadRequest) => Promise<void>;
};

type Status = 'idle' | 'finding' | 'noLocation' | 'downloading';

/**
 * Onboarding step (spec: Screens → 5. Onboarding, "Download the map for your
 * area"): finds the hunter, then offers the usual download sheet for the area
 * around them. The download keeps going after onboarding.
 */
export function MapDownloadStep({ onNext, onDownload }: Props) {
  const copy = onboardingCopy.map;
  const [status, setStatus] = useState<Status>('idle');
  const [bounds, setBounds] = useState<Bounds | null>(null);

  const findArea = async () => {
    setStatus('finding');
    const here = await ensureLocationPermission();
    if (!here) {
      setStatus('noLocation');
      return;
    }
    setStatus('idle');
    setBounds(boundsAroundPoint(here, ONBOARDING_MAP_RADIUS_M));
  };

  const download = async (request: DownloadRequest) => {
    await onDownload(request);
    setStatus('downloading');
  };

  return (
    <Screen title={copy.title} description={copy.body}>
      {status === 'downloading' ? (
        <>
          <Alert variant="success" live>
            {copy.downloading}
          </Alert>
          <Button variant="default" size="lg" label={copy.continue} onPress={onNext} />
        </>
      ) : (
        <FindArea status={status} onFind={() => void findArea()} onNext={onNext} />
      )}
      <DownloadAreaSheet
        visible={bounds !== null}
        bounds={bounds}
        intro={copy.sheetIntro}
        onStart={download}
        onClose={() => setBounds(null)}
      />
    </Screen>
  );
}

/** Find my area (it asks for location), or set it up later; a refused location says so. */
function FindArea({
  status,
  onFind,
  onNext,
}: {
  status: Exclude<Status, 'downloading'>;
  onFind: () => void;
  onNext: () => void;
}) {
  const copy = onboardingCopy.map;
  return (
    <>
      {status === 'noLocation' ? (
        <Alert variant="warning" live>
          {copy.noLocation}
        </Alert>
      ) : null}
      <Button
        variant="default"
        size="lg"
        icon={Download}
        label={status === 'finding' ? copy.finding : copy.findArea}
        loading={status === 'finding'}
        onPress={onFind}
      />
      <Button variant="ghost" label={radioCopy.pair.setUpLater} onPress={onNext} />
    </>
  );
}
