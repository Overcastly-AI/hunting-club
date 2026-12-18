// The radio buying guide's data (launch order S5, checked against the makers' stores on
// 2026-12-17): the one source of every radio's name, price, specs and what it is best for. /radios
// draws all of it, and the home page's radio line reads its prices from here. Retailers are plain
// text: no store links, no affiliate links.
import { APP_NAME } from '@huntclub/shared';

/** /radios' sections after its head, by their ids (the job test P08 reads them in order). */
export const RADIOS_SECTIONS = {
  needs: 'what-you-need',
  compare: 'compare',
  hunters: 'hunter-radios',
  beta: 'hunter-beta',
  relay: 'club-relay',
  setup: 'setup',
  list: 'beta-list',
} as const;

/** /radios' H1 (launch order S5, word for word). */
export const RADIOS_H1 = 'Best Meshtastic radios for hunting';

/** What every price on the site carries: LoRa hardware moves by a few dollars. */
export const PRICES_CHECKED = 'approx., checked Dec 2026';

/** A price seen at one store, as the store listed it. */
export interface StorePrice {
  readonly store: string;
  readonly price: string;
}

/** A radio the guide recommends. */
export interface RadioModel {
  /** Its anchor on /radios. */
  readonly id: string;
  readonly name: string;
  /** What kind of radio it is, in a few words ("pocket card"). */
  readonly kind: string;
  /** The rounded price range in whole dollars: `[low]` or `[low, high]`. */
  readonly usd: readonly [number] | readonly [number, number];
  /** The rest, one fact each. */
  readonly specs: readonly string[];
  readonly bestFor: string;
}

/** A radio a hunter carries: always with built-in GPS, so it shares the hunter's position. */
export interface HunterRadio extends RadioModel {
  /** Where the price was seen. */
  readonly seen: readonly StorePrice[];
  /** The screen, or none. */
  readonly screen: string | null;
  readonly antenna: string;
}

/** One of the relays a club can choose from, and its rounded price. */
export interface RelayOption {
  readonly name: string;
  readonly usd: readonly [number];
}

/** The club's relay: no GPS, any one of `options`. */
export interface RelayRadio extends RadioModel {
  readonly options: readonly RelayOption[];
}

/** The radios a hunter carries, in the guide's order. */
export const HUNTER_RADIOS = [
  {
    id: 't1000-e',
    name: 'Seeed SenseCAP Card Tracker T1000-E',
    kind: 'pocket card',
    usd: [40],
    seen: [{ store: 'Seeed Studio', price: '$39.90' }],
    screen: null,
    antenna: 'Internal',
    specs: [
      'Credit-card size, 6.5 mm thick',
      'IP65',
      'nRF52840 chip, multi-day battery',
      'Internal antenna: shorter range than an external whip',
    ],
    bestFor: 'Zero-fuss pocket carry with no antenna to snag.',
  },
  {
    id: 't-echo',
    name: 'LILYGO T-Echo',
    kind: 'e-ink handheld',
    usd: [70],
    seen: [{ store: 'Rokland', price: '$69.97' }],
    screen: '1.54" e-ink, readable in daylight',
    antenna: 'External',
    specs: ['Pocket handheld', 'nRF52840 chip', 'Replaceable external antenna'],
    bestFor: 'Hunters who want a screen and a replaceable antenna.',
  },
  {
    id: 'wismesh-pocket',
    name: 'RAKwireless WisMesh Pocket v3 (or v2)',
    kind: 'waterproof handheld',
    usd: [85, 90],
    seen: [
      { store: 'Rokland', price: '$84.97 (v3)' },
      { store: 'RAKwireless', price: '$89.97 (v2)' },
    ],
    screen: null,
    antenna: 'External SMA',
    specs: ['IP67 waterproof, injection-molded case', 'nRF52840 chip', 'Notification buzzer'],
    bestFor: 'Rain, mud and hard club use.',
  },
  {
    id: 'r1-neo',
    name: 'muzi works R1 Neo',
    kind: 'clip-on handheld',
    usd: [89],
    seen: [{ store: 'muzi works', price: '$89' }],
    screen: null,
    antenna: 'External SMA',
    specs: ['Compact nRF52840 handheld', '1500 mAh battery'],
    bestFor: 'Rugged clip-on pack carry.',
  },
] as const satisfies readonly HunterRadio[];

/** The club's optional relay on high ground: either of two solar nodes. */
export const RELAY_RADIO = {
  id: 'relay',
  name: 'Club relay on high ground (optional)',
  kind: 'solar relay',
  usd: [73, 99],
  options: [
    { name: 'Seeed SenseCAP Solar Node P1', usd: [73] },
    { name: 'RAK WisMesh Repeater Mini (solar)', usd: [99] },
  ],
  specs: [
    'No GPS needed: it stays in one place and passes messages along',
    'Solar powered',
    'Mount it on a clubhouse roof or a ridge',
  ],
  bestFor: 'Relaying across hollows a hunter’s radio cannot reach on its own.',
} as const satisfies RelayRadio;

/** Every radio on /radios: the hunters' four, then the club relay. */
export const RADIO_MODELS: readonly RadioModel[] = [...HUNTER_RADIOS, RELAY_RADIO];

/** A rounded price for reading: `~$40`, `~$85–$90`. */
export const approxPrice = (model: Pick<RadioModel, 'usd'>) =>
  `~${model.usd.map((n) => `$${n}`).join('–')}`;

/** The cheapest and the waterproof handheld, for the home page's one line. */
const [CARD, , WATERPROOF] = HUNTER_RADIOS;

/** The home page's radio line (launch order S2's words), its prices from the models above. */
export const RADIO_PRICE_LINE = `Works with stock Meshtastic GPS radios — from about $${CARD.usd[0]} for a ${CARD.kind} to about $${WATERPROOF.usd[0]} for a ${WATERPROOF.kind}.`;

/** What every hunter's radio must have: the callout at the top of /radios. */
export const RADIO_REQUIREMENTS = {
  title: 'What every hunter’s radio needs',
  items: [
    'Stock Meshtastic firmware. No custom firmware.',
    'The US 915 MHz version.',
    'Built-in GPS, so it can share your position.',
  ],
  skip: 'Skip boards without GPS, like a stock Heltec V3 or Heltec MeshPocket, unless one only sits in one place as a relay.',
} as const;

/** Setup in three steps. The app sets the radio up: the visitor never touches a setting. */
export const RADIO_SETUP = [
  {
    title: 'Buy a stock radio',
    text: 'Pick one with built-in GPS, the US 915 MHz version, on stock Meshtastic firmware.',
  },
  {
    title: 'Pair it over Bluetooth',
    text: `Turn the radio on, open ${APP_NAME} and pair it from the app.`,
  },
  {
    title: `${APP_NAME} sets it up`,
    text: 'The app sets the radio up for your party or club automatically. Nothing to configure.',
  },
] as const;
