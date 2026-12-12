/**
 * Why the radio did not deliver a packet, from what stock firmware tells the phone.
 *
 * The phone hears about a failed send two ways (firmware src/mesh/Router.cpp, MeshService.cpp):
 *
 * - A Routing reply (ROUTING_APP, `request_id` = our packet id) with an `error_reason`: from our
 *   own radio (it gave up, or could not encrypt the packet) or from the destination (it could
 *   not read a direct message).
 * - QueueStatus.res: the result of handing the packet to the mesh. When encryption fails,
 *   Router::send returns the Routing error itself as that result (PKI_SEND_FAIL_PUBLIC_KEY,
 *   NO_CHANNEL, TOO_LARGE), and QueueStatus usually reaches the phone before the matching
 *   Routing reply. Other results are the firmware's ErrorCode values (32 unknown, for example a
 *   full TX queue; 33 no interface; 34 interface disabled).
 *
 * Direct messages on firmware 2.5+ are encrypted to the destination's public key (from its
 * NodeInfo `user.public_key`); recent firmware refuses to send a direct message without that key
 * and rejects a direct text that is not encrypted that way.
 *
 * The app words each problem for hunters (no channel or key jargon); this module only names it.
 */
import { Mesh } from './protobufs';

export const SEND_PROBLEMS = [
  /** Our radio does not know the destination's public key yet (no NodeInfo heard from it). */
  'peer-unknown',
  /** The destination could not read it: it does not know our radio's public key yet. */
  'peer-does-not-know-us',
  /**
   * The destination heard it but could not read it: not on any of its channels, or it holds an
   * old key for our radio.
   */
  'unreadable',
  /** Nobody answered: out of range, or the reply could not reach us. */
  'no-answer',
  /** Our radio is busy (rate or duty-cycle limit, full TX queue): try again shortly. */
  'busy',
  /** Too big for one packet. */
  'too-large',
  /** Anything else the radio refused. */
  'radio',
] as const;
export type SendProblem = (typeof SEND_PROBLEMS)[number];

const E = Mesh.Routing_Error;
/** A routing code arrives as a plain number: compared as one. */
const NO_CHANNEL: number = E.NO_CHANNEL;

const ROUTING_PROBLEMS: Partial<Record<Mesh.Routing_Error, SendProblem>> = {
  [E.NO_ROUTE]: 'no-answer',
  [E.GOT_NAK]: 'no-answer',
  [E.TIMEOUT]: 'no-answer',
  [E.MAX_RETRANSMIT]: 'no-answer',
  [E.NO_RESPONSE]: 'no-answer',
  [E.NO_CHANNEL]: 'unreadable',
  [E.TOO_LARGE]: 'too-large',
  [E.DUTY_CYCLE_LIMIT]: 'busy',
  [E.RATE_LIMIT_EXCEEDED]: 'busy',
  [E.PKI_FAILED]: 'peer-unknown',
  [E.PKI_SEND_FAIL_PUBLIC_KEY]: 'peer-unknown',
  [E.PKI_UNKNOWN_PUBKEY]: 'peer-does-not-know-us',
};

/**
 * The problem behind a Routing error code (not NONE). `fromOurRadio`: our own radio sent it, so
 * NO_CHANNEL means our radio has no such channel, not that the destination could not read it.
 */
export function routingProblem(code: number, fromOurRadio = false): SendProblem {
  if (fromOurRadio && code === NO_CHANNEL) return 'radio';
  return ROUTING_PROBLEMS[code as Mesh.Routing_Error] ?? 'radio';
}

/** Firmware ErrorCode values a QueueStatus can carry (src/mesh/MeshTypes.h). */
export const FIRMWARE_ERRNO = {
  /** Also a full TX queue. */
  unknown: 32,
  noInterfaces: 33,
  disabled: 34,
} as const;

/** Routing errors Router::send hands back as QueueStatus.res when it cannot encrypt a packet. */
const ENCODE_ERRORS: readonly number[] = [E.NO_CHANNEL, E.TOO_LARGE, E.PKI_SEND_FAIL_PUBLIC_KEY];

/** A non-zero QueueStatus.res as a failed send: the code, a log-safe reason and the problem. */
export function queueRejection(res: number): {
  code: number;
  reason: string;
  problem: SendProblem;
} {
  if (ENCODE_ERRORS.includes(res)) {
    return { code: res, reason: routingReason(res), problem: routingProblem(res, true) };
  }
  return {
    code: res,
    reason: `QUEUE_${res}`,
    problem: res === FIRMWARE_ERRNO.unknown ? 'busy' : 'radio',
  };
}

/** A Routing error's log-safe name. */
export const routingReason = (code: number): string => E[code] ?? `ERROR_${code}`;
