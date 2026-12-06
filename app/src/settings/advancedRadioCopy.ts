/**
 * Every word of Advanced radio settings: the one screen that names channels, presets and regions
 * (docs/SPEC.md "Channels and onboarding": hunters never see them anywhere else, and
 * __tests__/copyScan.test.ts holds every other copy file to that). Never a key.
 */
export const advancedRadioCopy = {
  /** The row at the bottom of Your radio that opens the screen, and the screen's title. */
  title: 'Advanced radio settings',
  intro:
    'For anyone who also uses other Meshtastic apps. The app sets these for you, so they are read only here.',
  radio: {
    title: 'This radio',
    name: 'Name',
    firmware: 'Firmware',
    region: 'Region',
    preset: 'Modem preset',
    role: 'Role',
    notSet: 'Not set',
    /** Before the radio has been read (not connected yet, or still reading it). */
    unread: 'Connect your radio to read its settings.',
  },
  channels: {
    title: 'Channels',
    primary: 'Primary',
    secondary: (index: number) => `Secondary ${index}`,
  },
  repair: {
    detail: 'Disconnect this radio here, then pair it again.',
  },
  back: 'Back',
} as const;
