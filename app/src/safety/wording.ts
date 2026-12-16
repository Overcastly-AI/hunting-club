import type { HelpResponse, HelpState, SelfPromptEvent } from '@huntclub/core';
import { joinMeta } from '@huntclub/design';
import { HelpAnswer, type LatLon } from '@huntclub/mesh';

import { ASK_FOR_A_HAND, describeFreshness, formatClockTime, type Wording } from '@huntclub/shared';
import { OVERDUE_ALERT_TEXT, type Audience } from '../domain/audience';
import { distanceAndDirection } from '../map/geo';
import { placeLabel } from '../map/labels';
import type { IncomingAlert } from './alerts';

/**
 * Safety wording. Plain, calm, and never like an emergency call: no "SOS",
 * "emergency" or "911" except in the settings note that tells people to call 911 themselves.
 */

/**
 * Ask for a Hand's word under its hand on the map's sheet (every icon has a word label, docs/SPEC.md
 * Accessibility): the word its name starts with, so voice control finds it by what it shows.
 */
export const ASK_FOR_A_HAND_SHORT = ASK_FOR_A_HAND.split(' ')[0]!;

/** Our own prompt at sunset plus the grace time: in the app and on a locked phone. */
export const STILL_OUT = 'Still out?';

/** Shown in settings (docs/SPEC.md "Safety"); one source, shared with the Terms. */
export { SAFETY_NOTE } from '@huntclub/shared';

/** "Dale", "Dale and Sam", "Dale, Sam and Joe". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Answers to someone else's Ask for a Hand: the button, how it reads for the one who gave it, and
 * for everyone else. Calm, plain words: help from the party, never an emergency call.
 */
export const HELP_ANSWER_WORDS: Record<
  HelpAnswer,
  { button: string; mine: string; theirs: string }
> = {
  [HelpAnswer.Coming]: { button: 'I’m coming', mine: 'You’re coming', theirs: 'coming' },
  [HelpAnswer.CantCome]: { button: 'Can’t come', mine: 'You can’t come', theirs: 'can’t come' },
};

/** The answer buttons, in order. */
export const HELP_ANSWERS: readonly HelpAnswer[] = [HelpAnswer.Coming, HelpAnswer.CantCome];

/** Says where to change an answer once the alert is gone. */
export const CHANGE_ANSWER_HINT = 'You can change your answer from the map while they’re asking.';

/** "Dale and Sam are coming. Joe can’t come." Our own answer is left out (`except`). */
export function answersText(
  responses: readonly HelpResponse[] | undefined,
  nameOf: (node: number) => string,
  except?: number,
): string {
  const others = (responses ?? []).filter((r) => r.member !== except);
  return HELP_ANSWERS.flatMap((answer) => {
    const names = others.filter((r) => r.answer === answer).map((r) => nameOf(r.member));
    if (!names.length) return [];
    const verb = answer === HelpAnswer.Coming ? (names.length > 1 ? 'are ' : 'is ') : '';
    return [`${listNames(names)} ${verb}${HELP_ANSWER_WORDS[answer].theirs}.`];
  }).join(' ');
}

/** Our Ask for a Hand is kept on the phone and waits for the radio (just relaunched, off or out of range). */
export const HELP_WAITING_FOR_RADIO =
  'Saved on your phone. It goes out as soon as your radio links, and keeps trying until someone sees it.';

/**
 * Our Ask for a Hand ended because we left the party (core: HelpState.endedBy 'leftParty'): the
 * radio no longer reaches the party, so nobody would hear it. Calm and plain.
 */
export const HELP_ENDED_LEFT_PARTY =
  'Your Ask for a Hand ended when you left the party. No one could hear it after that.';

/** The slide could not start an Ask for a Hand (nothing kept): calm, and how to try again. */
export const HELP_NOT_STARTED = 'That didn’t go through. Slide again to ask for a hand.';

/**
 * Our Ask for a Hand went out, and the radio is not linked now (out of range, switched off, or the
 * phone lost Bluetooth): the next copy waits for it.
 */
export const HELP_NEXT_WAITS_FOR_RADIO = 'It tries again as soon as your radio links.';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * While it is being sent: how many copies left the phone, and what happens next. None yet (kept
 * on the phone): waiting for the radio, never "Sent 0 times". `radioLinked`: our radio can take a
 * copy now.
 */
function sendingDetail(attempts: number, radioLinked: boolean): string {
  if (!attempts) return HELP_WAITING_FOR_RADIO;
  const next = radioLinked ? 'It keeps trying until someone sees it.' : HELP_NEXT_WAITS_FOR_RADIO;
  return `Sent ${times(attempts)}. ${next}`;
}

/** Our own Ask for a Hand, as a title and a detail line. `radioLinked`: our radio is ready. */
export function helpProgress(
  state: HelpState,
  nameOf: (node: number) => string,
  audience: Audience,
  radioLinked: boolean,
): { title: string; detail: string } {
  const seen = listNames(state.acknowledgedBy.map(nameOf));
  const who = audience === 'club' ? 'club members' : 'your party';
  switch (state.status) {
    case 'sending':
      return {
        title: `Asking ${who} for a hand`,
        detail: sendingDetail(state.attempts, radioLinked),
      };
    case 'acknowledged':
      return {
        title: `Seen by ${seen}`,
        detail: answersText(state.responses, nameOf) || 'They know where you are.',
      };
    case 'cancelled':
      return {
        title: 'Stopped asking',
        detail:
          state.endedBy === 'leftParty'
            ? HELP_ENDED_LEFT_PARTY
            : seen
              ? `Seen by ${seen}.`
              : 'Nobody had seen it yet.',
      };
  }
}

const askingText = (name: string) => `${name} is asking for a hand`;

/** Title and detail for someone else's help request or overdue alert. */
export function incomingAlertText(
  alert: IncomingAlert,
  me: LatLon | undefined,
): { title: string; detail: string } {
  const title = alert.kind === 'help' ? askingText(alert.name) : `${alert.name} hasn’t checked out`;
  const where = joinMeta([
    alert.place ? placeLabel(alert.place) : undefined,
    alert.pin && me ? distanceAndDirection(me, alert.pin) : undefined,
  ]);
  const detail = where || 'Location not known';
  return { title, detail };
}

/** Another hunter ended their Ask for a Hand ("I'm OK"). */
export const stoppedAskingText = (name: string) => `${name} stopped asking for a hand.`;

/** The map's line for others' open Ask for a Hand: one by name, more by count. */
export function heardHelpLine(names: readonly string[]): string {
  return names.length === 1
    ? askingText(names[0]!)
    : `${names.length} hunters are asking for a hand`;
}

/** The detail line with the sender's own words under it, when they typed a note. */
export function withNote(detail: string, note: string | undefined): string {
  return note ? `${detail}\n“${note}”` : detail;
}

/**
 * How old the location on someone's Ask for a Hand is ("Location: 12 min ago"): the map's age
 * wording (describeFreshness), from when the pin's fix was taken.
 */
export function helpPinAgeText(pinAt: number, now: number): Wording {
  const age = describeFreshness(pinAt, now);
  return { short: `Location: ${age.short}`, spoken: `location ${age.spoken}` };
}

/** What happens if the "Still out?" prompt goes unanswered. */
export function stillOutDeadlineText(prompt: SelfPromptEvent, audience: Audience): string {
  return `If you don’t answer by ${formatClockTime(new Date(prompt.alertAt))}, ${
    OVERDUE_ALERT_TEXT[audience]
  }.`;
}

/** The "Still out?" prompt at our own deadline. */
export function selfPromptText(
  prompt: SelfPromptEvent,
  graceMinutes: number,
  audience: Audience,
): string {
  return `It’s ${graceMinutes} minutes past sunset. ${stillOutDeadlineText(prompt, audience)}`;
}
