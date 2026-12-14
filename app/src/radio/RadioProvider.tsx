import type { SafetyStore } from '@huntclub/core';
import type { ChannelSet } from '@huntclub/mesh';
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import { BoardRadioContext } from '../board/BoardRadio';
import { ChatRadioContext } from '../chat/ChatRadio';
import { CheckInRadioContext } from '../checkin/CheckInRadio';
import { StandListRadioContext } from '../club/StandListSync';
import { HarvestRadioContext } from '../harvest/HarvestRadio';
import { mapDataStore, type MapDataStore } from '../map/dataSource';
import { PartyRadioContext } from '../party/PartyRadio';
import { SafetyRadioContext } from '../safety/SafetyRadio';
import { forgetRadio } from './forgetRadio';
import type { RadioController } from './RadioController';
import type { RadioControllerDeps, RadioSnapshot } from './radioLink';
import type { RadioServices } from './RadioServices';
import type { RadioClub, RadioServicesOptions } from './radioServicesOptions';
import {
  useMapFeed,
  useRadioController,
  useRadioServices,
  useServiceViews,
  useServicesOptions,
  type RadioSetup,
} from './useRadioServices';

export type RadioContextValue = RadioSnapshot &
  Pick<
    RadioController,
    'pair' | 'reconnect' | 'allowBluetooth' | 'setOwner' | 'signalOf' | 'checkSignal'
  > & {
    /**
     * Forgets the radio, never leaving it sharing where it is (forgetRadio): resolves true once
     * forgotten, false when the hunter kept it.
     */
    forget: () => Promise<boolean>;
  };

const RadioContext = createContext<RadioContextValue | null>(null);

const RadioSetupContext = createContext<RadioSetup | null>(null);

/** The linked radio's setup (RadioServices.radioSetup); null with no radio link. */
export function useRadioSetup(): RadioSetup | null {
  return useContext(RadioSetupContext);
}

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
  const controller = useRadioController(deps);
  const options = useServicesOptions({ deps, serviceOptions, club, hiddenClubChannels });
  const services = useRadioServices(controller, options);
  const views = useServiceViews(services);
  useMapFeed(views.mapRadio, mapStore, services?.names, deps.away);
  const value = useRadioValue(controller, services, options.safetyStore);
  return (
    <RadioContexts value={value} services={services} views={views}>
      {children}
    </RadioContexts>
  );
}

/** The link's state with the controller's actions, as useRadio gives them. */
function useRadioValue(
  controller: RadioController,
  services: RadioServices | null,
  safetyStore: SafetyStore | undefined,
): RadioContextValue {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  return useMemo<RadioContextValue>(
    () => ({
      ...snapshot,
      pair: controller.pair,
      reconnect: controller.reconnect,
      allowBluetooth: controller.allowBluetooth,
      forget: () => forgetRadio({ controller, services, safetyStore }),
      setOwner: controller.setOwner,
      signalOf: controller.signalOf,
      checkSignal: controller.checkSignal,
    }),
    [snapshot, controller, services, safetyStore],
  );
}

/** Every radio context the screens read, from one link's services. */
function RadioContexts({
  value,
  services,
  views,
  children,
}: {
  value: RadioContextValue;
  services: RadioServices | null;
  views: ReturnType<typeof useServiceViews>;
  children: ReactNode;
}) {
  return (
    <RadioContext.Provider value={value}>
      <RadioSetupContext.Provider value={views.radioSetup}>
        <CheckInRadioContext.Provider value={views.checkInRadio}>
          <SafetyRadioContext.Provider value={services?.safetyRadio ?? null}>
            <ChatRadioContext.Provider value={services?.chatRadio ?? null}>
              <HarvestRadioContext.Provider value={services?.harvestRadio ?? null}>
                <BoardRadioContext.Provider value={views.boardRadio}>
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
