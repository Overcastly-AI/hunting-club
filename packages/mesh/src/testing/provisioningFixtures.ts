// Set-up shared by the provisioning tests. Not for production code.

import type { AdminMessage } from '../provisioning';
import { clubChannelSet, generatePartyChannelSet } from '../codec/channelUrl';
import { base64UrlEncode } from '@huntclub/shared';
import { seededRandom } from './seededRandom';

export const cases = (msgs: readonly AdminMessage[]) =>
  msgs.map((m) =>
    m.payloadVariant.case === 'setConfig'
      ? `setConfig:${m.payloadVariant.value.payloadVariant.case}`
      : m.payloadVariant.case,
  );

export const party = generatePartyChannelSet({ random: seededRandom(3) });

export const CLUB_KEY = base64UrlEncode(new Uint8Array(32).fill(7));

export const club = clubChannelSet(CLUB_KEY);
