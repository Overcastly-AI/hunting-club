// Check Out from the map (audit 2026-12-13): the sheet stays open until the check-out has gone, so
// a radio that did not send it is said there, and read out on iOS and Android alike.
import { CheckInMode } from '@huntclub/mesh';
import { render, screen } from '@testing-library/react-native';

import { heardUnasked, listenForAnnouncements } from '../../test-utils/announced';
import { checkedInRadio, checkingOutRadio } from '../../test-utils/checkInFixtures';
import { asPhone } from '../../test-utils/platform';
import { activateSlide } from '../../test-utils/slideGesture';
import { SAVED_FOR_RADIO, describeDelivery } from '../CheckInRadio';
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

// Safety audit 2026-12-16: Try again sends the same check-out (core keeps it until it goes), and a
// check-out with the radio away is done on the phone and said calmly.
it.each(['ios', 'android'] as const)(
  'on %s: Try again after a check-out the radio did not send sends it again, then closes',
  async (os) => {
    asPhone(os);
    const { radio, deliver } = checkingOutRadio();
    const onClose = jest.fn();
    await render(<CheckOutSheet radio={radio} visible onClose={onClose} />);
    await activateSlide(SLIDE_TO_CHECK_OUT);
    await deliver({ status: 'timeout' });
    expect(screen.getByText(NOT_SENT)).toBeTruthy();

    await activateSlide(SLIDE_TO_CHECK_OUT);
    expect(screen.getByText('Sending your check-out…')).toBeTruthy();
    await deliver({ status: 'sent' });
    expect(radio.checkIns.checkOut).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  },
);

it.each(['ios', 'android'] as const)(
  'on %s: with the radio away, says the check-out is saved for the radio and reads it out',
  async (os) => {
    asPhone(os);
    const announce = listenForAnnouncements();
    const radio = checkedInRadio('party', { mode: CheckInMode.Moving });
    jest.mocked(radio.checkIns.checkOut).mockReturnValue(null);
    const onClose = jest.fn();
    const view = await render(<CheckOutSheet radio={radio} visible onClose={onClose} />);
    await activateSlide(SLIDE_TO_CHECK_OUT);
    const saved = `Checked out. ${SAVED_FOR_RADIO}`;
    expect(screen.getByText(saved)).toBeTruthy();
    expect(heardUnasked(view.container, announce)).toContain(saved);
    expect(onClose).not.toHaveBeenCalled();
  },
);
