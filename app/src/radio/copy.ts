/**
 * Every word the radio screens show, in one place. Plain language for hunters:
 * no channels, keys, presets or regions (CLAUDE.md).
 */
export const radioCopy = {
  pair: {
    title: 'Pair your radio',
    intro: 'Turn your radio on and hold it near your phone.',
    findRadios: 'Find radios',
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
    tryAgain: 'Try again',
  },
  pin: {
    title: 'Pairing PIN',
    body: 'Your phone may ask for a PIN. If your radio has a screen, type the number it shows. If it has no screen, the PIN is',
  },
  repair: {
    title: 'Forget and re-pair',
    body: [
      'If your radio keeps disconnecting or will not connect, your phone and radio need to pair again.',
      'Open your phone’s Bluetooth settings, find the radio, and choose Forget (iPhone) or Unpair (Android).',
      'Then come back here and tap Find radios.',
    ],
    needed: 'Your phone and radio need to pair again.',
    openSettings: 'Open Bluetooth settings',
    forgetHere: 'Forget this radio',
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
  signal: {
    strong: 'Strong signal',
    good: 'Good signal',
    weak: 'Weak signal',
  },
  link: {
    none: 'No radio paired',
    connecting: 'Connecting to your radio…',
    loading: 'Reading your radio…',
    ready: 'Connected to your radio',
    reconnecting: 'Radio out of reach. Reconnecting…',
    disconnected: 'Radio disconnected',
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
    /** iOS system prompt (NSBluetoothAlwaysUsageDescription), set in app.config.ts. */
    iosBluetoothUsage:
      'Hunt Club Mesh uses Bluetooth to talk to your radio, so you can text and share your location with your party without cell service.',
    bluetoothOff: 'Bluetooth is off. Turn it on to use your radio.',
  },
  service: {
    title: 'Connected to your radio',
    body: 'Keeping your radio link open for texts and alerts.',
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
