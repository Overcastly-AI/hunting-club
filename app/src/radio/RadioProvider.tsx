import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { MemorySafetyStore } from '@huntclub/core';
import type { ChannelSet, MeshClient } from '@huntclub/mesh';

import { BoardRadioContext } from '../board/BoardRadio';
import { ChatRadioContext } from '../chat/ChatRadio';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { StandListRadioContext } from '../club/StandListSync';
import { HarvestRadioContext } from '../harvest/HarvestRadio';
import { mapDataStore, type MapDataStore } from '../map/dataSource';
import { connectMapData } from '../map/meshMapData';
import { PartyRadioContext } from '../party/PartyRadio';
import { SafetyRadioContext } from '../safety/SafetyRadio';
import { RadioController, type RadioControllerDeps, type RadioSnapshot } from './RadioController';
import {
  DEFAULT_SERVICES_OPTIONS,
  RadioServices,
  clubLinkKey,
  type RadioClub,
  type RadioServicesOptions,
  type RadioSetupStatus,
} from './RadioServices';

export type RadioContextValue = RadioSnapshot &
  Pick<
    RadioController,
    'pair' | 'reconnect' | 'allowBluetooth' | 'forget' | 'setOwner' | 'signalOf' | 'checkSignal'
  >;

const RadioContext = createContext<RadioContextValue | null>(null);

/** Whether the app's radio settings are on the linked radio, and a way to try again. */
export type RadioSetup = { status: RadioSetupStatus; retry: () => void };
const RadioSetupContext = createContext<RadioSetup | null>(null);

/** The linked radio's setup (RadioServices.radioSetup); null with no radio link. */
export function useRadioSetup(): RadioSetup | null {
  return useContext(RadioSetupContext);
}

const noServices = () => undefined;

/** Radio link state and actions. The only way screens talk to the radio. */
export function useRadio(): RadioContextValue {
  const value = useOptionalRadio();
  if (!value) throw new Error('useRadio must be used inside <RadioProvider>');
  return value;
}

/** The radio link outside a RadioProvider is null: for blocks a screen may draw without one. */
export function useOptionalRadio(): RadioContextValue | null {
  return useContext(RadioContext);
}

type Props = RadioControllerDeps & {
  children: ReactNode;
  /** Settings for the core services (defaults: free party). Read once, at mount. */
  services?: Partial<RadioServicesOptions>;
  /**
   * The signed-in account's club (from the club layer). A reload of the same club goes into the
   * live services (RadioServices.setClub); another club, or none, builds new ones (clubLinkKey).
   */
  club?: RadioClub | null;
  /** Hidden clubs' channels (another account's): never used (RadioServicesOptions). */
  hiddenClubChannels?: readonly ChannelSet[];
  /** Where the map's data goes (defaults to the app's store). */
  mapStore?: MapDataStore;
};

/**
 * Exposes one RadioController to the app; reconnects to the remembered radio
 * on mount. For each radio link it creates the core services once
 * (RadioServices) and provides them to the screens, and feeds the map.
 */
export function RadioProvider({
  children,
  services: serviceOptions,
  club,
  hiddenClubChannels,
  mapStore = mapDataStore,
  ...deps
}: Props) {
  // One controller for the provider's lifetime; deps are fixed at mount.
  const [controller] = useState(() => new RadioController(deps));

  useEffect(() => {
    void controller.init();
    return () => {
      void controller.dispose();
    };
  }, [controller]);

  const [baseOptions] = useState<RadioServicesOptions>(() => ({
    ...DEFAULT_SERVICES_OPTIONS,
    // One store for every services this provider builds (the app gives SQLite's).
    safetyStore: new MemorySafetyStore(),
    ...(deps.clientOptions?.random ? { random: deps.clientOptions.random } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    ...serviceOptions,
  }));
  const options = useMemo<RadioServicesOptions>(
    () => ({
      ...baseOptions,
      ...(club ? { club } : {}),
      ...(hiddenClubChannels?.length ? { hiddenClubChannels } : {}),
    }),
    [baseOptions, club, hiddenClubChannels],
  );
  const [services, setServices] = useState<RadioServices | null>(null);
  const linkKey = clubLinkKey(club);

  // The options the next services start from (read when a radio link comes or the club link
  // changes); set before the effect below runs.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  }, [options]);

  // New services for each radio link, or another club; the old ones are disposed with it. Our
  // check-in, an Ask for a Hand and "Still out?" come back into the new ones (safetyStore).
  useEffect(() => {
    let current: RadioServices | null = null;
    const replace = (next: RadioServices | null) => {
      current?.dispose();
      current = next;
      setServices(next);
    };
    const build = (client: MeshClient) => new RadioServices(client, latest.current);
    const off = controller.on('client', (client) => replace(client ? build(client) : null));
    if (controller.client) replace(build(controller.client));
    return () => {
      off();
      current?.dispose();
    };
  }, [controller, linkKey]);

  // The same club reloaded (a sync, an admin's edit): into the live services, never rebuilt, so
  // an Ask for a Hand, our check-in, "Still out?" and what the board heard all carry on.
  useEffect(() => {
    services?.setClub({
      ...(options.club ? { club: options.club } : {}),
      ...(options.hiddenClubChannels ? { hiddenClubChannels: options.hiddenClubChannels } : {}),
    });
  }, [services, options]);
  // The club's views (stands, zones, grace time) are new after setClub: render them.
  const subscribe = useCallback(
    (onChange: () => void) => services?.on('change', onChange) ?? noServices,
    [services],
  );
  const mapRadio = useSyncExternalStore(subscribe, () => services?.mapRadio ?? null);
  const checkInRadio = useSyncExternalStore(subscribe, () => services?.checkInRadio ?? null);
  const boardRadio = useSyncExternalStore(subscribe, () => services?.boardRadio ?? null);
  const setupStatus = useSyncExternalStore(subscribe, () => services?.radioSetup ?? null);
  const radioSetup = useMemo<RadioSetup | null>(
    () =>
      services && setupStatus
        ? { status: setupStatus, retry: () => void services.retryRadioSetup() }
        : null,
    [services, setupStatus],
  );

  // The map shows live party members while there is a link, with the club's stand and zone names
  // as they are now (a club reload gives a new mapRadio, so this runs again).
  const names = services?.names;
  const { away } = deps;
  useEffect(() => {
    if (!mapRadio) return;
    // Paced, and paused while the app is away (the app passes appAway); safety is not.
    const stop = connectMapData(mapRadio, mapStore, names, Date.now, { away });
    return () => {
      stop();
      // Keep the last known positions, but never show them as live.
      const last = mapStore.getSnapshot();
      mapStore.set({ ...last, mesh: { ...last.mesh, radioConnected: false } });
    };
  }, [mapRadio, mapStore, names, away]);

  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const value = useMemo<RadioContextValue>(
    () => ({
      ...snapshot,
      pair: controller.pair,
      reconnect: controller.reconnect,
      allowBluetooth: controller.allowBluetooth,
      forget: controller.forget,
      setOwner: controller.setOwner,
      signalOf: controller.signalOf,
      checkSignal: controller.checkSignal,
    }),
    [snapshot, controller],
  );

  return (
    <RadioContext.Provider value={value}>
      <RadioSetupContext.Provider value={radioSetup}>
        <CheckInRadioContext.Provider value={checkInRadio}>
          <SafetyRadioContext.Provider value={services?.safetyRadio ?? null}>
            <ChatRadioContext.Provider value={services?.chatRadio ?? null}>
              <HarvestRadioContext.Provider value={services?.harvestRadio ?? null}>
                <BoardRadioContext.Provider value={boardRadio}>
                  <PartyRadioContext.Provider value={services?.party ?? null}>
                    <StandListRadioContext.Provider value={services?.standList ?? null}>
                      {children}
                    </StandListRadioContext.Provider>
                  </PartyRadioContext.Provider>
                </BoardRadioContext.Provider>
              </HarvestRadioContext.Provider>
            </ChatRadioContext.Provider>
          </SafetyRadioContext.Provider>
        </CheckInRadioContext.Provider>
      </RadioSetupContext.Provider>
    </RadioContext.Provider>
  );
}
