// Check Out from the map (audit 2026-12-13): the sheet stays open until the check-out has gone, so
// a radio that did not send it is said there, and read out on iOS and Android alike.
import { render, screen } from '@testing-library/react-native';

import { heardUnasked, listenForAnnouncements } from '../../test-utils/announced';
import { checkingOutRadio } from '../../test-utils/checkInFixtures';
import { asPhone } from '../../test-utils/platform';
import { activateSlide } from '../../test-utils/slideGesture';
import { describeDelivery } from '../CheckInRadio';
import { CheckOutSheet, SLIDE_TO_CHECK_OUT } from '../CheckOutSheet';

afterEach(() => jest.restoreAllMocks());

const NOT_SENT = describeDelivery({ status: 'timeout' }, '').text;

it.each(['ios', 'android'] as const)(
  'on %s: a check-out the radio did not send keeps the sheet open, says so and reads it out',
  async (os) => {
    asPhone(os);
    const announce = listenForAnnouncements();
    const { radio, deliver } = checkingOutRadio();
    const onClose = jest.fn();
    const view = await render(<CheckOutSheet radio={radio} visible onClose={onClose} />);
    await activateSlide(SLIDE_TO_CHECK_OUT);
    expect(heardUnasked(view.container, announce)).toContain('Sending your check-out…');
    expect(onClose).not.toHaveBeenCalled();

    await deliver({ status: 'timeout' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(NOT_SENT)).toBeTruthy();
    expect(heardUnasked(view.container, announce)).toContain(NOT_SENT);
  },
);

it('closes once the check-out has gone', async () => {
  const { radio, deliver } = checkingOutRadio();
  const onClose = jest.fn();
  await render(<CheckOutSheet radio={radio} visible onClose={onClose} />);
  await activateSlide(SLIDE_TO_CHECK_OUT);
  await deliver({ status: 'sent' });
  expect(onClose).toHaveBeenCalledTimes(1);
});
