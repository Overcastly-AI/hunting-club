import type { SafetyStore } from '@huntclub/core';

import { confirm } from '../permissions/askPermission';
import { radioCopy } from './copy';
import type { RadioController } from './RadioController';
import type { RadioServices } from './RadioServices';

/** What forgetting the radio reads and does. */
export type ForgetRadioDeps = {
  controller: Pick<RadioController, 'forget'>;
  /** The radio link's services; null with no link (Bluetooth not allowed, a failed pairing). */
  services: Pick<RadioServices, 'location' | 'checkIns'> | null;
  /** Where our check-in is kept while there is no link (the services' SafetyStore). */
  safetyStore: SafetyStore | undefined;
};

/** Checked in: as the link's services say, else as kept on the phone. */
async function isCheckedIn({ services, safetyStore }: ForgetRadioDeps): Promise<boolean> {
  if (services) return services.checkIns.current !== null;
  const saved = await safetyStore?.load().catch(() => null);
  return Boolean(saved?.checkIn);
}

/**
 * Forgets the radio (RadioController.forget) without leaving it sharing where it is: a forgotten
 * radio keeps its settings, and one still sharing positions would go on broadcasting them with
 * no phone to check it out. A linked radio has sharing taken off every channel first, and the
 * forget waits for it (LocationShare.release). One that could not be told while we are checked
 * in (out of reach, or it refused the write) is forgotten only once the hunter says so, after
 * being told to check out first. Resolves true once forgotten, false when the hunter kept it.
 */
export async function forgetRadio(deps: ForgetRadioDeps): Promise<boolean> {
  const sharingOff = (await deps.services?.location.release()) ?? false;
  if (!sharingOff && (await isCheckedIn(deps))) {
    const words = radioCopy.repair.stillSharing;
    if (!(await confirm(words.title, words.body, words.forget, { destructive: true }))) {
      return false;
    }
  }
  await deps.controller.forget();
  return true;
}
