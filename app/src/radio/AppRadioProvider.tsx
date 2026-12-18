import { useMemo, type ReactNode } from 'react';

import {
  hasRadioService,
  isRadioServiceRunning,
  startRadioService,
  stopRadioService,
} from '../../modules/radio-service';
import { ChatHistorySync } from '../chat/ChatHistorySync';
import { useClub } from '../club/ClubProvider';
import { StandListSync } from '../club/StandListSync';
import { clearPairedRadio, loadPairedRadio, savePairedRadio } from '../db/pairedRadio';
import { sqlitePartyStore } from '../db/partyStore';
import { sqliteSafetyStore } from '../db/safetyStore';
import { appAway } from '../notifications/away';
import {
  bluetoothAccess,
  ensureBluetoothPermission,
  mayStartRadioService,
} from '../permissions/bluetooth';
import { phoneFix } from '../permissions/location';
import { useProfile } from '../profile/ProfileProvider';
import { keptBackgroundLink } from './backgroundLink';
import { BleTransport } from './BleTransport';
import { radioCopy } from './copy';
import { withHeadlessKeepAlive } from './headlessKeepAlive';
import { randomBytes } from './random';
import type { BackgroundLink, CreateTransport, PairedRadioStore } from './radioLink';
import { OwnerSync } from './OwnerSync';
import { RadioProvider } from './RadioProvider';
import { useAppDatabase } from '../db/useAppDatabase';

const createBleTransport: CreateTransport = (radio, { retryFirstConnect }) =>
  new BleTransport({ peripheralId: radio.peripheralId, retryFirstConnect });

/**
 * The Android foreground service, started while on screen and retried on return, with the
 * HeadlessJS task that keeps JavaScript timers running while it runs (Android only).
 */
const androidForegroundService: BackgroundLink = hasRadioService
  ? keptBackgroundLink({
      service: withHeadlessKeepAlive({
        start: (taskKey) => startRadioService(radioCopy.service, taskKey),
        isRunning: isRadioServiceRunning,
        stop: stopRadioService,
      }),
      mayStart: mayStartRadioService,
      away: appAway,
    })
  : { start: () => undefined, stop: () => undefined };

const clientOptions = { random: randomBytes };

/** Allowed (Bluetooth itself may be off: the link waits for it). */
const askBluetooth = async () => (await ensureBluetoothPermission()) !== 'denied';

/**
 * RadioProvider wired to Bluetooth, SQLite and the Android foreground service.
 * Keeps the radio's owner name in step with the hunter's profile.
 */
export function AppRadioProvider({ children }: { children: ReactNode }) {
  const db = useAppDatabase();
  const store = useMemo<PairedRadioStore>(
    () => ({
      load: () => loadPairedRadio(db),
      save: (radio) => savePairedRadio(db, radio),
      clear: () => clearPairedRadio(db),
    }),
    [db],
  );
  // The party, and our check-in, Ask for a Hand and "Still out?" across relaunches and new links;
  // the phone's fix goes out while checked in when the radio has no GPS fix of its own, and is
  // read only while the app is on screen (away).
  const services = useMemo(
    () => ({
      partyStore: sqlitePartyStore(db),
      safetyStore: sqliteSafetyStore(db),
      phoneFix,
      away: appAway,
    }),
    [db],
  );
  // Club check-in, whole-club chat and the club channel of the signed-in account's club;
  // another account's club channel is never used.
  const { radioClub, hiddenClubChannels } = useClub();
  const { profile } = useProfile();
  return (
    <RadioProvider
      store={store}
      createTransport={createBleTransport}
      background={androidForegroundService}
      bluetoothAccess={bluetoothAccess}
      askBluetooth={askBluetooth}
      away={appAway}
      clientOptions={clientOptions}
      services={services}
      club={radioClub}
      hiddenClubChannels={hiddenClubChannels}
    >
      <OwnerSync profile={profile} />
      <StandListSync />
      <ChatHistorySync />
      {children}
    </RadioProvider>
  );
}
