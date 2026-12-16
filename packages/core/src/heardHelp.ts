/**
 * Another hunter's Ask for a Hand as HelpInbox keeps it (helpInbox.ts), what the inbox keeps on
 * the phone (a kept request and one heard again are merged in helpInbox.ts). Never log it: a note
 * is something the sender typed.
 */
import type { LatLon } from '@huntclub/mesh';
import type { MemberCheckIn } from './memberCheckIn';
import type { HelpRef, HelpResponse } from './helpAnswers';
import type { Heard } from './heardIn';
import type { PendingHelpReply } from './helpReplies';
import type { ReplyRoute } from './replyRoute';

/** Another hunter's Ask for a Hand, as it first arrived. */
export interface HeardHelp {
  /** The request's message id (the same on every retry). */
  id: number;
  sender: number;
  /** When we first heard it (ms). */
  heardAt: number;
  /** The request's own time (Unix seconds), when it had one: a later CheckOut of theirs ends it. */
  sentAt?: number;
  /** Where the sender was, from the freshest copy of the request heard. */
  pin?: LatLon;
  /**
   * When the pin's fix was taken (ms, the sender's clock): its age, "x min ago". Absent in one
   * kept before it was.
   */
  pinAt?: number;
  note?: string;
  /** The sender's check-in as the board had it when the request arrived (their stand or zone). */
  checkIn?: MemberCheckIn;
  /** The hunter answered the alert or put it away: it is not shown full screen again. */
  seen?: boolean;
  /** Everyone's latest answer, ours included (helpAnswers.ts). */
  responses?: HelpResponse[];
  /** When the asker ended it ("I'm OK"), as heard here (ms). */
  endedAt?: number;
  /** The party it was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
  /**
   * How our answer goes back (its channel, or the asker alone for a direct message); absent in
   * one kept before it was (channel 0, to everyone).
   */
  replyRoute?: ReplyRoute;
}

/** A request as something heard (heardIn.ts): about its sender. */
export const helpHeard = (help: HeardHelp): Heard => ({
  node: help.sender,
  heardAt: help.heardAt,
  ...(help.party !== undefined ? { party: help.party } : {}),
});

/** What the inbox keeps on the phone (core's SafetyKeeper). */
export interface HelpInboxState {
  /** Requests not closed yet, oldest first. */
  open: HeardHelp[];
  /** Requests the hunter closed, most recent last: heard again, they stay closed. */
  closed: HelpRef[];
  /** Our answers still being sent (the radio has not acked them). Absent in older snapshots. */
  replying?: PendingHelpReply[];
}

export interface HelpInboxEvents {
  /**
   * What `all` or `state` returns changed: a request heard, brought back or closed, or our answer
   * still being sent (another copy, or it got out).
   */
  change: HeardHelp[];
  /** The hunter answered (or changed their answer to) this request here. */
  answered: HelpRef;
}
