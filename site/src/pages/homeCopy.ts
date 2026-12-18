// The words of the home page (Home.tsx), launch order S2 (word for word where the order gives
// them), each fact from its one source: the prices, the party size, the captures, the club page's
// lines and the privacy lines.
import {
  APP_NAME,
  ASK_FOR_A_HAND,
  CLUB_PRICING,
  FREE_PARTY_MAX_MEMBERS,
  RADIO_IS_FREE,
} from '@huntclub/shared';
import type { CompareGroup } from '../compare';
import { CONDITIONS } from '../features';
import { type Shot, SHOTS } from '../images';
import { LOCATION_SHARED, NO_ACCOUNT, SHARED_WHILE } from '../privacy';
import { RADIO_PRICE_LINE } from '../radios';

const { year } = CLUB_PRICING.intervals;

export const HERO = {
  h1: 'The hunting club app that works with no cell service',
  lede: 'Your whole club on one live map: who is in which stand, who is not back yet, and club chat, carried by small Meshtastic radios instead of cell towers. Free for hunters. One price for the whole club.',
  /** Under the buttons; "Which radio?" follows it as a link (faq.ts WHICH_RADIO). */
  note: 'iPhone beta. Each hunter needs a Meshtastic radio with GPS.',
} as const;

/** The problem strip: what goes wrong today, one line each. */
export const PROBLEMS = {
  title: 'Where a hunting day goes wrong',
  items: [
    {
      title: 'No bars in the creek bottom',
      text: 'Cell-only apps stop updating when you leave the blacktop.',
    },
    {
      title: 'A paper sheet at the gate',
      text: 'Nobody knows which stand is taken until they walk in on someone.',
    },
    {
      title: 'A group text nobody reads after dark',
      text: 'Headcounts and late returns should not depend on a signal.',
    },
  ],
} as const;

export const HOW_IT_WORKS = {
  title: 'How it works',
  /** The two-sentence Meshtastic explainer (order S2, word for word). */
  lede: 'Meshtastic is an open-source protocol that runs on inexpensive, license-free LoRa radios. Your iPhone pairs with a pocket radio over Bluetooth, and the radios relay positions, check-ins and texts across your property with no cell towers and no monthly radio fee.',
  steps: [
    {
      title: 'Pair a radio',
      text: 'Any radio with GPS that runs stock Meshtastic firmware. The app sets it up over Bluetooth.',
    },
    {
      title: 'Scan your party’s QR code',
      text: `Up to ${FREE_PARTY_MAX_MEMBERS} of you on the same map and chat. No channels or radio settings to learn.`,
    },
    {
      title: 'Check in',
      text: `At a stand, right where you are, or on the move. Your location is shared only ${SHARED_WHILE}.`,
    },
  ],
} as const;

export const FOR_CLUBS = {
  title: 'For clubs: the board replaces the sign-in sheet',
  lede: 'Members check in at a stand, in a zone, at a spot or on the move, and the whole club sees it on their phones and on the clubhouse wall. If someone is not back by sunset plus the club’s grace time, the club and the board get an overdue alert.',
  admin: {
    shot: SHOTS.admin,
    text: 'The admin runs the club from a browser: properties, zones, stands, members, invites and guest passes.',
  },
} as const;

/** A capture with its one line. */
export interface Captioned {
  readonly shot: Shot;
  readonly text: string;
}

export const FREE_FOR_HUNTERS = {
  title: 'Free for hunters',
  lede: `No club needed. ${RADIO_IS_FREE}`,
  rows: [
    {
      title: `Up to ${FREE_PARTY_MAX_MEMBERS} in a party`,
      text: `Scan one QR code and share a live map, chat, check-ins, ${ASK_FOR_A_HAND} and overdue alerts with your party.`,
    },
    {
      title: 'No account',
      text: 'Nothing to sign up for and nothing to sign in to. The free app never calls our servers.',
    },
    {
      title: 'Free USGS topo and aerial, offline',
      text: `Download the maps to your phone before you go. ${CONDITIONS}, all on the same map.`,
    },
  ],
  shots: [
    {
      shot: SHOTS.party,
      text: 'Your party on the map, each ringed by how long ago their radio was heard.',
    },
    {
      shot: SHOTS.offline,
      text: 'Aerial saved on the phone and marked Offline.',
    },
  ] satisfies readonly Captioned[],
} as const;

/**
 * Why Overcastly: by kind of tool, never by name, while Legal clears comparison facts (order S2).
 * Hardware is left out of every column.
 */
export const COMPARE = {
  title: `Why ${APP_NAME}`,
  lede: 'Compared by kind of tool, for a club of 15 hunting ground with no cell service. Phones, radios and satellite devices are bought separately in every case.',
  first: 'What you get',
  columns: ['Cell-only hunting apps', 'Satellite messengers', APP_NAME],
  groups: [
    {
      rows: [
        {
          feature: 'Works with no cell service',
          values: ['Saved maps only, no live positions', 'yes', 'yes'],
        },
        {
          feature: 'Per-hunter radio or satellite fee',
          values: ['None, but needs a signal', 'A monthly plan per device', 'None'],
        },
        {
          feature: 'Club stand board and overdue alerts',
          values: ['Only with a signal', 'no', 'yes'],
        },
        {
          feature: 'Annual cost for a 15-member club',
          values: [
            'A club plan or a fee per member',
            'A satellite plan for each hunter',
            `${year.amount} for the club`,
          ],
        },
      ],
    },
  ] satisfies readonly CompareGroup[],
} as const;

export const RADIOS = {
  title: 'Radios',
  /** Order S2's words, the prices from the radio guide's models (radios.ts). */
  text: RADIO_PRICE_LINE,
  more: 'You buy the radio once. There is no monthly radio fee, and the app sets it up for you over Bluetooth, with no channels or settings to learn.',
} as const;

/** Safety is free whatever a club pays (the home page's privacy rows and /about's funding). */
export const SAFETY_NOT_PAID = {
  title: 'Safety is never behind a plan',
  text: `${RADIO_IS_FREE} ${ASK_FOR_A_HAND} and overdue alerts keep working whatever a club pays.`,
} as const;

export const PRIVACY = {
  title: 'Privacy',
  rows: [
    { title: 'No account for free hunters', text: NO_ACCOUNT },
    { title: `Shared only ${SHARED_WHILE}`, text: LOCATION_SHARED },
    SAFETY_NOT_PAID,
  ],
  shot: {
    shot: SHOTS.checkIn,
    text: 'Before you check in, the app says so: nobody can see you yet.',
  } satisfies Captioned,
} as const;
