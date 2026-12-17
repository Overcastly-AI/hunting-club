/**
 * FakeRadio's parts, made and wired to each other (FakeTransport.ts). Each owns its state and
 * reaches the others only through the small interface its constructor takes.
 */
import type { FakeAir } from './fakeAir';
import type { AirPacket, AirResult, FakeRadioOptions, RadioControls } from './fakeRadioTypes';
import { RadioState } from './fakeRadioState';
import { PhoneLink } from './fakeRadioLink';
import { PhonePackets } from './fakeRadioPhone';
import { RadioAdmin } from './fakeRadioAdmin';
import { RadioOnAir } from './fakeRadioAir';

export interface RadioParts {
  readonly state: RadioState;
  readonly link: PhoneLink;
  readonly phone: PhonePackets;
  readonly admin: RadioAdmin;
  readonly air: RadioOnAir;
}

/** What the radio itself gives its parts. */
export interface RadioShell {
  /** Transmits on `air` as this radio (FakeAir.transmit takes the radio as the sender). */
  readonly transmit: (air: FakeAir, p: AirPacket) => AirResult;
  /** What the test set to script the radio. */
  readonly controls: RadioControls;
}

export function composeRadio(
  opts: FakeRadioOptions,
  { transmit, controls }: RadioShell,
): RadioParts {
  const state = new RadioState(opts);
  const link = new PhoneLink({
    state,
    controls,
    traffic: {
      configRequested: () => phone.newConnection(),
      packet: (p) => phone.handle(p),
    },
  });
  const admin = new RadioAdmin({ state, link });
  const air = new RadioOnAir({ state, controls, link, transmit });
  const phone = new PhonePackets({
    state,
    controls,
    link,
    transmit,
    applyAdmin: (a) => admin.apply(a),
    sendOurNodeInfo: (to, channel) => air.sendOurNodeInfo(to, channel),
  });
  return { state, link, phone, admin, air };
}
