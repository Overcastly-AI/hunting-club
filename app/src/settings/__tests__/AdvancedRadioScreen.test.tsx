import { channelSetWithKey, PARTY_CHANNEL_NAME, Protobufs } from '@huntclub/mesh';
import { FakeRadio } from '@huntclub/mesh/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { radioCopy } from '../../radio/copy';
import { textScaleFor } from '@huntclub/design';

import { a11yProblems, setLargeText, setPhoneTextAt100 } from '../../test-utils/a11yAudit';
import { RADIO_A, REMEMBERED_RADIO } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { inTheme } from '../../test-utils/themeAudit';
import { AdvancedRadioScreen } from '../AdvancedRadioScreen';
import { advancedRadioCopy as copy } from '../advancedRadioCopy';

const { Config } = Protobufs;
const PSK = new Uint8Array(32).fill(7);

/** A party's channels and LoRa settings, in the EU on MediumSlow (or an unnamed channel's). */
const party = (name?: string) =>
  channelSetWithKey(PSK, {
    ...(name === undefined ? {} : { name }),
    region: Config.Config_LoRaConfig_RegionCode.EU_868,
    modemPreset: Config.Config_LoRaConfig_ModemPreset.MEDIUM_SLOW,
  });

/** A radio on our party channel and an unnamed secondary. */
const radio = () =>
  new FakeRadio({
    ...RADIO_A,
    firmwareVersion: '2.7.26.54e0d8d',
    lora: party().loraConfig!,
    channels: [...party().settings, ...party('').settings],
  });

async function show(opts: { remembered?: boolean; textSize?: '200' } = {}) {
  const onForgotten = jest.fn();
  const onDone = jest.fn();
  const screenUi = <AdvancedRadioScreen onForgotten={onForgotten} onDone={onDone} />;
  const rendered = await renderWithRadio(
    opts.textSize ? await inTheme(screenUi, 'red', opts.textSize) : screenUi,
    { radio: radio(), remembered: opts.remembered === false ? null : REMEMBERED_RADIO },
  );
  return { ...rendered, onForgotten, onDone };
}

/** A readout row's spoken label: "Region, EU 868". */
const readout = (label: string) => screen.getByLabelText(new RegExp(`^${label}, `));

describe('Advanced radio settings', () => {
  it('reads the radio’s name, firmware, region, preset, role and channel names, read only', async () => {
    await show();
    expect(await screen.findByLabelText(`${copy.radio.region}, EU 868`)).toBeTruthy();
    expect(readout(copy.radio.name).props.accessibilityLabel).toBe('Name, Jake radio');
    expect(readout(copy.radio.firmware).props.accessibilityLabel).toBe('Firmware, 2.7.26.54e0d8d');
    expect(readout(copy.radio.preset).props.accessibilityLabel).toBe('Modem preset, MediumSlow');
    expect(readout(copy.radio.role).props.accessibilityLabel).toBe('Role, Client');
    expect(screen.getByLabelText(`Primary, ${PARTY_CHANNEL_NAME}`)).toBeTruthy();
    // An unnamed channel is called by its preset, as the firmware does.
    expect(screen.getByLabelText('Secondary 1, MediumSlow')).toBeTruthy();
    // Read only: nothing here changes a setting, and no key is ever shown.
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(screen.queryByText(/key|psk/i)).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual([
      radioCopy.repair.title,
      copy.back,
    ]);
  });

  it('forgets the radio and opens pairing on Forget and re-pair', async () => {
    const { store, onForgotten } = await show();
    await screen.findByLabelText(`${copy.radio.region}, EU 868`);
    await fireEvent.press(screen.getByRole('button', { name: radioCopy.repair.title }));
    await waitFor(() => expect(onForgotten).toHaveBeenCalled());
    expect(store.value).toBeNull();
  });

  it('asks to connect the radio when there is none to read, with nothing to forget', async () => {
    const { onDone } = await show({ remembered: false });
    expect(await screen.findByText(copy.radio.unread)).toBeTruthy();
    expect(screen.queryByText(copy.channels.title)).toBeNull();
    expect(screen.queryByRole('button', { name: radioCopy.repair.title })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: copy.back }));
    expect(onDone).toHaveBeenCalled();
  });

  it('keeps every word whole and every tap 48 px at 200% text', async () => {
    setLargeText();
    const { view } = await show();
    await screen.findByLabelText(`${copy.radio.region}, EU 868`);
    expect(a11yProblems(view.container)).toEqual([]);
  });
});

describe('Advanced radio settings', () => {
  it('keeps every word whole at the app’s own 200 % Text size, in red light', async () => {
    setPhoneTextAt100();
    const { view } = await show({ textSize: '200' });
    await screen.findByLabelText(`${copy.radio.region}, EU 868`);
    expect(a11yProblems(view.container, { textFactor: textScaleFor('200', 1).factor })).toEqual([]);
  });
});
