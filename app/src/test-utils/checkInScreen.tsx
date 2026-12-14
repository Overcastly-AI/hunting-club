/** The Check In screen over a CheckInRadio fake (checkInFixtures). */
import { render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { CheckInScreen } from '../checkin/CheckInScreen';
import { WHERE_ARE_YOU_HUNTING } from '../checkin/CheckInHeader';
import { answerPermissionAlerts } from './alerts';
import { CHECK_IN_HERE } from './checkInFixtures';
import { placePhone } from './fakeMapLibre';

/** Renders Check In with `radio` (none: no radio linked). */
export function renderCheckIn(
  radio: CheckInRadio | null,
  props: ComponentProps<typeof CheckInScreen> = {},
) {
  return render(
    <CheckInRadioContext.Provider value={radio}>
      <CheckInScreen {...props} />
    </CheckInRadioContext.Provider>,
  );
}

/** The hooks every Check In screen test file runs: permissions answered, the phone at CHECK_IN_HERE. */
export function checkInScreenHooks() {
  beforeEach(() => {
    answerPermissionAlerts();
    placePhone(CHECK_IN_HERE);
  });
}

/** Renders Check In with `radio` (as renderCheckIn) and waits for its header. */
export async function showCheckIn(
  radio: CheckInRadio | null,
  props: ComponentProps<typeof CheckInScreen> = {},
) {
  await renderCheckIn(radio, props);
  await screen.findByText(WHERE_ARE_YOU_HUNTING);
}

/** The check-in modes offered, by spoken name. */
export const modeNames = () =>
  screen.getAllByRole('radio').map((node) => node.props.accessibilityLabel);
