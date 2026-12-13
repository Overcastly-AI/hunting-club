import { MemorySafetyStore } from '@huntclub/core';
import type { ChannelSet, MeshClient } from '@huntclub/mesh';
import { useLatest } from '@huntclub/shared/useLatest';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import type { MapDataStore } from '../map/dataSource';
import { connectMapData, type MapNames, type MapRadio } from '../map/meshMapData';
import { RadioController } from './RadioController';
import type { RadioControllerDeps } from './radioLink';
import { RadioServices } from './RadioServices';
import {
  DEFAULT_SERVICES_OPTIONS,
  clubLinkKey,
  clubUpdateOf,
  type RadioClub,
  type RadioServicesOptions,
} from './radioServicesOptions';
import type { RadioSetupStatus } from './radioSetup';

/** Whether the app's radio settings are on the linked radio, and a way to try again. */
export type RadioSetup = { status: RadioSetupStatus; retry: () => void };

const noServices = () => undefined;

/** One RadioController for the provider's lifetime (deps are fixed at mount), started on mount. */
export function useRadioController(deps: RadioControllerDeps): RadioController {
  const [controller] = useState(() => new RadioController(deps));

  useEffect(() => {
    void controller.init();
    return () => {
      void controller.dispose();
    };
  }, [controller]);
  return controller;
}

type ServicesInput = {
  deps: RadioControllerDeps;
  /** Settings for the core services (defaults: free party). Read once, at mount. */
  serviceOptions: Partial<RadioServicesOptions> | undefined;
  club: RadioClub | null | undefined;
  hiddenClubChannels: readonly ChannelSet[] | undefined;
};

/** The services' options: fixed at mount, with the club and hidden channels as they are now. */
function useServicesOptions({ deps, serviceOptions, club, hiddenClubChannels }: ServicesInput) {
  const [baseOptions] = useState<RadioServicesOptions>(() => ({
    ...DEFAULT_SERVICES_OPTIONS,
    // One store for every services this provider builds (the app gives SQLite's).
    safetyStore: new MemorySafetyStore(),
    ...(deps.clientOptions?.random ? { random: deps.clientOptions.random } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    ...serviceOptions,
  }));
  return useMemo<RadioServicesOptions>(
    () => ({
      ...baseOptions,
      ...(club ? { club } : {}),
      ...(hiddenClubChannels?.length ? { hiddenClubChannels } : {}),
    }),
    [baseOptions, club, hiddenClubChannels],
  );
}

/**
 * The core services for each radio link (RadioServices), built again for another club or none
 * (clubLinkKey); a reload of the same club goes into the live ones (RadioServices.setClub).
 */
export function useRadioServices(
  controller: RadioController,
  input: ServicesInput,
): RadioServices | null {
  const options = useServicesOptions(input);
  const [services, setServices] = useState<RadioServices | null>(null);
  const linkKey = clubLinkKey(input.club);

  // The options the next services start from (read when a radio link comes or the club link
  // changes); set before the effect below runs.
  const latest = useLatest(options);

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
  }, [controller, linkKey, latest]);

  // The same club reloaded (a sync, an admin's edit): into the live services, never rebuilt, so
  // an Ask for a Hand, our check-in, "Still out?" and what the board heard all carry on.
  useEffect(() => {
    services?.setClub(clubUpdateOf(options));
  }, [services, options]);
  return services;
}

/** The services' club views (new after setClub) and radio setup, rendered as they change. */
export function useServiceViews(services: RadioServices | null) {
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
  return { mapRadio, checkInRadio, boardRadio, radioSetup };
}

/**
 * The map shows live party members while there is a link, with the club's stand and zone names
 * as they are now (a club reload gives a new mapRadio, so this runs again).
 */
export function useMapFeed(
  mapRadio: MapRadio | null,
  mapStore: MapDataStore,
  names: MapNames | undefined,
  away: RadioControllerDeps['away'],
): void {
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
}
