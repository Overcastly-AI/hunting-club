/** A RadioController over the mesh FakeRadio, for the controller's tests. */
import { FakeRadio, seededRandom } from '@huntclub/mesh/testing';

import { RadioController } from '../radio/RadioController';
import type { RadioControllerDeps, RadioSnapshot } from '../radio/radioLink';
import { FOUND_RADIO, RADIO_A, backgroundSpy, memoryStore } from './radioFixtures';

/** One phone: a controller whose transport is the given FakeRadio (`deps` adds or replaces). */
export function controllerPhone(
  radio: FakeRadio,
  store = memoryStore(),
  seed = 1,
  deps: Partial<RadioControllerDeps> = {},
) {
  const background = backgroundSpy();
  const controller = new RadioController({
    store,
    background,
    createTransport: () => radio,
    clientOptions: { random: seededRandom(seed), pacingMs: 0 },
    now: () => 1_000,
    ...deps,
  });
  return { controller, store, background };
}

/** Waits until the snapshot matches (FakeRadio answers asynchronously). */
export function untilSnapshot(
  controller: RadioController,
  check: (s: RadioSnapshot) => boolean,
): Promise<RadioSnapshot> {
  return new Promise((resolve) => {
    if (check(controller.getSnapshot())) return resolve(controller.getSnapshot());
    const off = controller.subscribe(() => {
      const s = controller.getSnapshot();
      if (check(s)) {
        off();
        resolve(s);
      }
    });
  });
}

/** A phone paired with `radio` (RADIO_A by default) whose link is ready. */
export async function readyPhone(radio = new FakeRadio(RADIO_A), store = memoryStore()) {
  const phone = controllerPhone(radio, store);
  await phone.controller.pair(FOUND_RADIO);
  await untilSnapshot(phone.controller, (s) => s.link === 'ready' && s.radio !== null);
  return { ...phone, radio };
}
