/** Renders UI inside a RadioProvider whose radio is the mesh FakeRadio. */
import { FakeRadio, seededRandom } from '@huntclub/mesh/testing';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import type { PairedRadio } from '../db/pairedRadio';
import type { MapDataStore } from '../map/dataSource';
import { RadioProvider } from '../radio/RadioProvider';
import type { RadioClub, RadioServicesOptions } from '../radio/radioServicesOptions';
import { backgroundSpy, memoryStore, RADIO_A } from './radioFixtures';

type Options = {
  radio?: FakeRadio;
  remembered?: PairedRadio | null;
  /** Random seed for this phone's radio client (give each phone its own). */
  seed?: number;
  services?: Partial<RadioServicesOptions>;
  mapStore?: MapDataStore;
  /** The club layer's club (what a club sync gives the radio). */
  club?: RadioClub;
};

export async function renderWithRadio(ui: ReactElement, opts: Options = {}) {
  const radio = opts.radio ?? new FakeRadio(RADIO_A);
  const store = memoryStore(opts.remembered ?? null);
  const background = backgroundSpy();
  const clientOptions = { random: seededRandom(opts.seed ?? 1), pacingMs: 0 };
  const tree = (club: RadioClub | undefined) => (
    <RadioProvider
      store={store}
      background={background}
      createTransport={() => radio}
      clientOptions={clientOptions}
      {...(opts.services ? { services: opts.services } : {})}
      {...(opts.mapStore ? { mapStore: opts.mapStore } : {})}
      {...(club ? { club } : {})}
    >
      {ui}
    </RadioProvider>
  );
  const view = await render(tree(opts.club));
  /** The club reloaded (a sync), or none (signed out): the provider gets it, as the app's does. */
  const setClub = (club: RadioClub | undefined) => view.rerender(tree(club));
  return { radio, store, background, view, setClub };
}
