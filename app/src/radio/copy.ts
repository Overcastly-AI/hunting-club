import { NO_RADIO_PAIRED } from '@huntclub/shared';

import { PERMISSION_FIXES } from '../permissions/reasons';

const FORGET_RADIO = 'Forget this radio';
const FIND_RADIOS = 'Find radios';

/**
 * Every word the radio screens show, in one place. Plain language for hunters:
 * no channels, keys, presets or regions (CLAUDE.md).
 */
export const radioCopy = {
  pair: {
    title: 'Pair your radio',
    findRadios: FIND_RADIOS,
    searching: 'Looking for radios…',
    searchAgain: 'Search again',
    noneFoundTitle: 'No radios found',
    noneFound: 'Make sure your radio is on, close by, and not connected to another phone.',
    connect: 'Connect',
    connecting: 'Connecting…',
    connectedTo: (name: string) => `Connected to ${name}`,
    done: 'Done',
    setUpLater: 'Set up later',
    disconnect: 'Disconnect',
    failed: 'Could not connect. Check the PIN and try again.',
    /** Connected, but the phone could not save the radio (RadioNotSavedError): not the PIN. */
    notSaved: 'Your phone couldn’t save this radio. Try pairing again.',
    tryAgain: 'Try again',
  },
  /**
   * The three setup steps (Design, 2026-12-17) on onboarding and Pair your radio, in order: each
   * its title and one line. Plain words: no channels, presets or regions.
   */
  setupSteps: {
    title: 'Set up your radio',
    steps: [
      { title: 'Power on radio', detail: 'Turn your radio on and hold it near your phone.' },
      { title: 'Tap to pair', detail: `Tap ${FIND_RADIOS}, then your radio’s name.` },
      { title: 'Ready on map', detail: 'Your party shows on the map, with no cell service.' },
    ],
    /** Beside a step: finished, or the one to do now (status is a word, never colour alone). */
    done: 'Done',
    now: 'Now',
    /** Spoken for each step: "Step 1 of 3: Power on radio. Done." */
    spoken: (n: number, of: number, title: string, state: string | null) =>
      `Step ${n} of ${of}: ${title}.${state ? ` ${state}.` : ''}`,
  },
  /**
   * Pair your radio's one help card: the PIN, then Forget and re-pair. Two short paragraphs, so
   * its Open Bluetooth settings sits whole above the fold on a 390 x 844 phone, Set up later and
   * all (UI Director, 2026-12-18).
   */
  pairHelp: {
    title: 'Pairing help',
    /** Followed by the radio's fixed PIN (MESHTASTIC_BLE.defaultFixedPin) and a full stop. */
    pin: 'Asked for a PIN? Type the number your radio shows. No screen? The PIN is',
  },
  repair: {
    title: 'Forget and re-pair',
    body: `Keeps disconnecting or won’t connect? Forget and re-pair: in your phone’s Bluetooth settings, choose Forget (iPhone) or Unpair (Android) on the radio, then tap ${FIND_RADIOS}.`,
    needed: 'Your phone and radio need to pair again.',
    openSettings: 'Open Bluetooth settings',
    forgetHere: FORGET_RADIO,
    /**
     * Asked before forgetting a radio that could not be told to stop sharing where it is (checked
     * in, the radio out of reach): a forgotten radio keeps its settings.
     */
    stillSharing: {
      title: `${FORGET_RADIO}?`,
      body: 'Check out first, or this radio keeps sharing where it is.',
      forget: 'Forget anyway',
    },
  },
  /**
   * The shared "Pair your radio" block (NeedsRadio) on screens that need a radio: why each one
   * needs it. The button is pair.title.
   */
  needsRadio: {
    checkIn: 'Check-ins travel over your radio, so your party can see you with no cell service.',
    askForHand: 'Ask for a Hand pings your party over your radio, with no cell service.',
    chat: 'Messages travel over your radio, with no cell service.',
  },
  /**
   * How well your radio hears another person's radio over the mesh (meshSignal.ts reads
   * @huntclub/mesh readSignal). Honest about relays: a relayed packet's signal is the nearest
   * relay's, never the person's own radio.
   */
  meshSignal: {
    level: { strong: 'Strong', ok: 'OK', weak: 'Weak' },
    direct: 'direct',
    /**
     * "Via 2 relays", from the counted phrase ("2 relays", shared pluralize in meshSignal.ts).
     */
    relays: (relays: string) => `Via ${relays}`,
    /** The signal of a relayed packet: from the nearest relay. "nearest OK". */
    nearest: (level: string) => `nearest ${level}`,
    heard: 'Heard',
    /** Spoken on a person's row (party, club members), which opens their signal. */
    rowHint: 'Shows how well your radio hears theirs',
    /** "Heard 2 minutes ago". */
    heardAgo: (ago: string) => `Heard ${ago}`,
    notHeardFor: (span: string) => `Not heard for ${span}`,
    notHeardYet: 'Not heard yet',
    spoken: {
      direct: (level: string) => `${level} signal, heard direct`,
      directOnly: 'Heard direct',
      relayed: (relays: string, level: string) =>
        `Heard through ${relays}. Signal from the nearest relay is ${level}`,
      relayedOnly: (relays: string) => `Heard through ${relays}`,
      level: (level: string) => `${level} signal`,
    },
    sheet: {
      title: (name: string) => `Signal to ${name}`,
      relayNote: (name: string) =>
        `Relayed messages only show how well you hear the nearest relay, not ${name}’s radio. Check signal measures every hop.`,
      directNote: 'Heard straight from their radio, with no relay in between.',
      check: 'Check signal',
      checking: 'Checking signal…',
      checkHint: 'Sends one small test message there and back. Takes up to a minute.',
      result: 'Last check',
      /** The whole path, there and back: its weakest hop. */
      path: (level: string) => `${level} all the way, there and back`,
      pathUnknown: 'Their radio answered, but did not measure the signal',
      tooSoon: (span: string) => `To save radio airtime, you can check again in ${span}.`,
      noAnswer: (name: string) =>
        `${name}’s radio didn’t answer. They may be out of range, or their radio is off.`,
      notSent: 'Your radio isn’t connected. Connect it and try again.',
      done: 'Done',
    },
  },
  link: {
    none: NO_RADIO_PAIRED,
    connecting: 'Connecting to your radio…',
    loading: 'Reading your radio…',
    ready: 'Connected to your radio',
    reconnecting: 'Radio out of reach. Reconnecting…',
    disconnected: 'Radio disconnected',
    permissionDenied: PERMISSION_FIXES.bluetooth.deniedTitle,
    permissionNeeded: PERMISSION_FIXES.bluetooth.neededTitle,
  },
  info: {
    battery: (percent: number) => `Battery ${percent}%`,
    /** Battery level 101: charging, or a radio with no battery. */
    powered: 'Charging or plugged in',
    batteryUnknown: 'Battery unknown',
    /** A battery reading the radio has not refreshed for a while: "Battery 80% (25 min ago)". */
    batteryAsOf: (reading: string, ago: string) => `${reading} (${ago})`,
    firmware: (version: string) => `Software ${version}`,
  },
  permissions: {
    bluetoothOff: 'Bluetooth is off. Turn it on to use your radio.',
  },
  /** The Android notice while the app keeps its radio link (from pairing or launch, not only once linked). */
  service: {
    title: 'Radio link on',
    body: 'Keeping your radio link open, so texts and alerts reach you with the screen off.',
    channelName: 'Radio link',
  },
  /** Putting the app's settings on the radio (RadioServices.radioSetup). */
  setup: {
    failedTitle: 'Radio setup didn’t finish',
    failed:
      'Your radio may not reach your party or club until it does. Keep it on and close to your phone, then try again.',
    retry: 'Try again',
    needsSettingTitle: 'Your radio needs one more setting',
    needsSetting:
      'Your radio can’t send until it knows where in the world it is. Set it in Advanced radio settings.',
    openAdvanced: 'Open Advanced radio settings',
  },
  settingsEntry: 'Your radio',
} as const;
