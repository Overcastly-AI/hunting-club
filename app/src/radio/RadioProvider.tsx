import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { ChannelSet, MeshClient } from '@huntclub/mesh';

import { BoardRadioContext } from '../board/BoardRadio';
import { ChatRadioContext } from '../chat/ChatRadio';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { HarvestRadioContext } from '../harvest/HarvestRadio';
import { mapDataStore, type MapDataStore } from '../map/dataSource';
import { connectMapData } from '../map/meshMapData';
import { PartyRadioContext } from '../party/PartyRadio';
import { SafetyRadioContext } from '../safety/SafetyRadio';
import { RadioController, type RadioControllerDeps, type RadioSnapshot } from './RadioController';
import {
  DEFAULT_SERVICES_OPTIONS,
  RadioServices,
  type RadioClub,
  type RadioServicesOptions,
} from './RadioServices';

export type RadioContextValue = RadioSnapshot &
  Pick<RadioController, 'pair' | 'reconnect' | 'forget' | 'setOwner'>;

const RadioContext = createContext<RadioContextValue | null>(null);

/** Radio link state and actions. The only way screens talk to the radio. */
export function useRadio(): RadioContextValue {
  const value = useContext(RadioContext);
  if (!value) throw new Error('useRadio must be used inside <RadioProvider>');
  return value;
}

type Props = RadioControllerDeps & {
  children: ReactNode;
  /** Settings for the core services (defaults: free party). Read once, at mount. */
  services?: Partial<RadioServicesOptions>;
  /** The signed-in account's club (from the club layer); changing it rebuilds the services. */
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

  // The services last built: on the same radio link, new ones (the club reloaded) keep our
  // open check-in rather than forget it.
  const last = useRef<RadioServices | null>(null);

  // New services for each radio link; the old ones are disposed with it.
  useEffect(() => {
    let current: RadioServices | null = null;
    const replace = (next: RadioServices | null) => {
      current?.dispose();
      current = next;
      last.current = next;
      setServices(next);
    };
    const build = (client: MeshClient) => {
      const previous = last.current;
      const resumeCheckIn = previous?.client === client ? previous.checkIns.current : null;
      return new RadioServices(client, { ...options, resumeCheckIn });
    };
    const off = controller.on('client', (client) => replace(client ? build(client) : null));
    if (controller.client) replace(build(controller.client));
    return () => {
      off();
      current?.dispose();
    };
  }, [controller, options]);

  // The map shows live party members while there is a link.
  useEffect(() => {
    if (!services) return;
    const stop = connectMapData(services.mapRadio, mapStore, options.names);
    return () => {
      stop();
      // Keep the last known positions, but never show them as live.
      const last = mapStore.getSnapshot();
      mapStore.set({ ...last, mesh: { ...last.mesh, radioConnected: false } });
    };
  }, [services, mapStore, options.names]);

  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const value = useMemo<RadioContextValue>(
    () => ({
      ...snapshot,
      pair: controller.pair,
      reconnect: controller.reconnect,
      forget: controller.forget,
      setOwner: controller.setOwner,
    }),
    [snapshot, controller],
  );

  return (
    <RadioContext.Provider value={value}>
      <CheckInRadioContext.Provider value={services?.checkInRadio ?? null}>
        <SafetyRadioContext.Provider value={services?.safetyRadio ?? null}>
          <ChatRadioContext.Provider value={services?.chatRadio ?? null}>
            <HarvestRadioContext.Provider value={services?.harvestRadio ?? null}>
              <BoardRadioContext.Provider value={services?.boardRadio ?? null}>
                <PartyRadioContext.Provider value={services?.party ?? null}>
                  {children}
                </PartyRadioContext.Provider>
              </BoardRadioContext.Provider>
            </HarvestRadioContext.Provider>
          </ChatRadioContext.Provider>
        </SafetyRadioContext.Provider>
      </CheckInRadioContext.Provider>
    </RadioContext.Provider>
  );
}
