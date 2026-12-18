// The one list of icons no screen may draw (docs/ART_DIRECTION.md: no waves, arcs, signal bars
// or antenna shapes; the OVERCAST trademark guardrail). eslint.config.js bans importing them from
// lucide in every React workspace, so a new screen cannot bring one back.

/** Whole icon families: the stem and every variant lucide adds to it (RadioTower, WifiOff). */
const BANNED_ICON_FAMILIES = [
  'Radio',
  'Wifi',
  'Signal',
  'Waves',
  'AudioLines',
  'Satellite',
  'Vibrate',
];

/** Single icons drawn with waves, arcs or an antenna. */
const BANNED_ICONS = [
  'Antenna',
  'BluetoothSearching',
  'Podcast',
  'Rss',
  'AudioWaveform',
  'Cast',
  'Nfc',
  'SmartphoneNfc',
  'Radar',
  'Router',
  'Volume1',
  'Volume2',
  'Airplay',
  'BallWave',
  'FileSignal',
  'MicSignal',
  'MicAudioLines',
  'WarehouseWaves',
  'PhoneCall',
];

const LUCIDE_PACKAGES = ['lucide-react', 'lucide-react-native'];

/**
 * Every exported name of a banned icon: lucide exports each icon bare, as `<Name>Icon` and as
 * `Lucide<Name>`.
 */
const BANNED_ICON_PATTERN = `^(?:Lucide)?(?:(?:${BANNED_ICON_FAMILIES.join('|')})[A-Za-z0-9]*|${BANNED_ICONS.join('|')})(?:Icon)?$`;

const MESSAGE =
  'No wave, arc, signal bar or antenna icons (docs/ART_DIRECTION.md, the trademark guardrail): use Bluetooth, Search, Link2/Unlink or MapPin/MapPinOff.';

/** no-restricted-imports options: the banned icons, and no deep import that would hide one. */
const bannedIconImports = {
  patterns: [
    { group: LUCIDE_PACKAGES, importNamePattern: BANNED_ICON_PATTERN, message: MESSAGE },
    {
      group: LUCIDE_PACKAGES.map((name) => `${name}/*`),
      message: `Import icons from the lucide package itself, so the banned-icon rule sees them.`,
    },
  ],
};

module.exports = { BANNED_ICON_FAMILIES, BANNED_ICONS, LUCIDE_PACKAGES, bannedIconImports };
