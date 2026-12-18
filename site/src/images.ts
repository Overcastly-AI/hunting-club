// The site's pictures: real captures of the phone app and the club admin, in the dark and the
// daylight theme, and the USGS aerial behind the home hero. scripts/images.py writes the files
// and img/images.json (each one's size); Vite fingerprints them into assets/ at build time.
import { APP_LABELS } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import SIZES from './img/images.json';

const URLS = import.meta.glob<string>('./img/*.{webp,avif}', {
  query: '?url',
  import: 'default',
  eager: true,
});

function url(file: string): string {
  const found = URLS[`./img/${file}`];
  if (!found) throw new Error(`No picture ${file} in site/src/img (scripts/images.py)`);
  return found;
}

function size(name: string): { width: number; height: number } {
  const found = (SIZES as Record<string, { width: number; height: number }>)[name];
  if (!found) throw new Error(`No size for ${name} in site/src/img/images.json`);
  return found;
}

/** A capture in both themes: the page shows the one matching the device's light or dark setting. */
export interface Shot {
  /** The dark capture, and the default. */
  readonly dark: string;
  /** The daylight capture, shown when the device prefers light. */
  readonly daylight: string;
  readonly width: number;
  readonly height: number;
  /** What it shows, for a screen reader. */
  readonly alt: string;
  /** A capture of the phone screen: drawn at about the phone's own width, never stretched. */
  readonly phone: boolean;
}

/**
 * A capture by name. A portrait one is a phone screen; a landscape crop of the phone (one cut
 * short under its content) says so with `phone`.
 */
const shot = (name: string, alt: string, options: { phone?: true } = {}): Shot => {
  const dims = size(`${name}-dark`);
  return {
    dark: url(`${name}-dark.webp`),
    daylight: url(`${name}-daylight.webp`),
    ...dims,
    alt,
    phone: options.phone ?? dims.height > dims.width,
  };
};

/** The home hero's ground: the example property from the air (decorative, so no words). */
export const HERO_AERIAL = {
  avif: url('hero-aerial.avif'),
  webp: url('hero-aerial.webp'),
  ...size('hero-aerial'),
} as const;

/** The sample club's zones, as the captures show them (the app's screenshot mode). */
const { north: NORTH, creek: CREEK } = SAMPLE_PROPERTY.zones;
const ZONES = `${NORTH.name} and ${CREEK.name} zones`;

export const SHOTS = {
  heroApp: shot(
    'hero-app',
    `The app’s map of a club: the property line, the ${ZONES}, and three hunters, each ringed by how long ago their radio was heard, with Check In at the bottom.`,
  ),
  party: shot(
    'tile-party',
    `Two hunters in the ${CREEK.name} zone, each with their name and how many minutes ago their radio was heard.`,
  ),
  checkIn: shot(
    'tile-check-in',
    'The bottom of the map: Not checked in, Nobody can see you yet, with Ask for a Hand and Check In.',
  ),
  offline: shot(
    'tile-offline',
    'Map layers: the basemaps, with Aerial saved on the phone and marked Offline, and Hybrid and Topo needing signal.',
  ),
  admin: shot(
    'tile-admin',
    'The club admin in a browser: the stands, each with its zone and whether it is available, beside the property map and its zones.',
  ),
  featureMap: shot(
    'feature-map',
    `The live map, checked in at a stand: the club’s property line, the ${ZONES}, and three hunters out.`,
  ),
  featureCheckIn: shot(
    'feature-check-in',
    'Check In: at a stand, in a zone, right here or on the move. The club’s stands are listed nearest first, one available and one with the hunter already in it named.',
  ),
  featureSafety: shot(
    'feature-safety',
    'Ask for a Hand: it pings club members with where you are, sent with a slide.',
  ),
  featureChat: shot(
    'feature-chat',
    'Whole-club chat over the radio, with quick replies along the bottom.',
  ),
  featureHarvests: shot(
    'feature-harvests',
    'Log a harvest: pick the species, sex and who to share it with, private by default.',
  ),
  featureBoard: shot(
    'feature-board',
    'The clubhouse board on a wall tablet: the property map with the hunters out, sunrise and sunset, who is out now and where, and the open stands.',
  ),
  featureRoster: shot(
    'feature-roster',
    'The club’s members in the club admin: each member with their role (admin, member, or a guest until a set date), their paired radio and the day they joined, with an Invite members button.',
  ),
  featureMapPack: shot(
    'feature-map-pack',
    `${APP_LABELS.savedOnThisPhone}: the ${APP_LABELS.clubMap.toLowerCase()} of ${SAMPLE_PROPERTY.name}, downloaded, with a button to download the map for another area.`,
    { phone: true },
  ),
} as const satisfies Record<string, Shot>;
