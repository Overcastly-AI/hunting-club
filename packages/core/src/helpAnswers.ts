/**
 * Answers to an Ask for a Hand (HelpReply app messages): "Coming" or "Can't come". The one rule,
 * shared by the asker's HelpRequester and everyone else's HelpInbox: one answer per person, and the
 * latest from a person wins. Later by the sender's clock (`time`) wins; an answer with an older
 * time heard after a newer one (a slow relay) is dropped; with equal or unknown times, the one
 * heard last wins. Repeats of one answer (same sender and message id) never reach here: MeshClient
 * de-duplicates them.
 */
import { AppMessageType, type AppMessage, type HelpAnswer, type HelpReply } from '@huntclub/mesh';

/** One person's answer to an Ask for a Hand. */
export interface HelpResponse {
  /** Node number of who answered. */
  member: number;
  answer: HelpAnswer;
  /** The answer's own time (Unix seconds), when it had one. */
  time?: number;
  /** When this phone heard it, or sent it (ms). */
  heardAt: number;
}

/** Which Ask for a Hand: who asked and its message id. */
export interface HelpRef {
  sender: number;
  id: number;
}

/** The HelpReply in `message` when it answers `ref`'s request, else undefined. */
export function replyTo(message: AppMessage, ref: HelpRef): HelpReply | undefined {
  return message.type === AppMessageType.HelpReply &&
    message.subject === ref.sender &&
    message.ackedId === ref.id
    ? message
    : undefined;
}

/** A HelpReply heard (or sent) at `heardAt`, as kept. */
export function responseOf(reply: HelpReply, heardAt: number): HelpResponse {
  return {
    member: reply.sender,
    answer: reply.answer,
    ...(reply.time ? { time: reply.time } : {}),
    heardAt,
  };
}

/**
 * The answers with `next` in, replacing that person's earlier answer, or null when `next` is
 * older than the answer already kept for them (nothing changes).
 */
export function withLatestAnswer(
  responses: readonly HelpResponse[],
  next: HelpResponse,
): HelpResponse[] | null {
  const prev = responses.find((r) => r.member === next.member);
  if (prev?.time !== undefined && next.time !== undefined && next.time < prev.time) return null;
  return [...responses.filter((r) => r.member !== next.member), next];
}

/**
 * Two lists of answers to one request as one, each person's latest (withLatestAnswer): `later`'s
 * answers are taken as heard after `earlier`'s, so they win a tie.
 */
export function mergeAnswers(
  earlier: readonly HelpResponse[],
  later: readonly HelpResponse[],
): HelpResponse[] {
  return later.reduce((all, next) => withLatestAnswer(all, next) ?? all, [...earlier]);
}

/** `member`'s latest answer, if they gave one. */
export function answerOf(
  responses: readonly HelpResponse[] | undefined,
  member: number,
): HelpAnswer | undefined {
  return responses?.find((r) => r.member === member)?.answer;
}
