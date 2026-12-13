/** The Check In screen over a CheckInRadio fake (checkInFixtures). */
import { render } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { CheckInScreen } from '../checkin/CheckInScreen';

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
