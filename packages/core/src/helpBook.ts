/**
 * The other hunters' Ask for a Hand heard here, as HelpInbox (helpInbox.ts) keeps them: open
 * (oldest first) and closed by the hunter, each once by sender and message id, with our answers
 * still being sent (helpReplies.ts). HelpInbox hears the mesh; this keeps the book.
 */
import { Emitter, appMessageKey, type HelpRequest } from '@huntclub/mesh';
import { KEPT_SAFETY_RECORDS, SECOND_MS } from './config';
import { jsonCopy, resolveContext, type CoreContext, type ResolvedContext } from './context';
import { withLatestAnswer, type HelpRef, type HelpResponse } from './helpAnswers';
import type { HeardHelp, HelpInboxEvents } from './heardHelp';
import { HelpReplies } from './helpReplies';
import type { HelpRetrySchedule } from './retry';

export class HelpBook extends Emitter<HelpInboxEvents> {
  protected readonly ctx: ResolvedContext;
  protected readonly open = new Map<string, HeardHelp>();
  protected readonly closed = new Map<string, HelpRef>();
  /**
   * When the asker ended a request we did not hold (ms), heard before the phone's kept requests
   * came back (a new radio link): if one of them is that request, it comes back ended, not dropped.
   */
  protected readonly endedEarly = new Map<string, number>();
  /** Our latest answer to each request, still being sent until the radio acks it. */
  protected readonly replies: HelpReplies;

  /** `schedule`: the must-arrive retry schedule for our answers. */
  constructor(ctx: CoreContext, schedule: HelpRetrySchedule) {
    super();
    this.ctx = resolveContext(ctx);
    this.replies = new HelpReplies(this.ctx, schedule, () => this.emit('change', this.all));
  }

  /** Requests not closed yet, oldest first. */
  get all(): HeardHelp[] {
    return [...this.open.values()].map((h) => jsonCopy(h));
  }

  /** The hunter answered the alert or put it away: it stays open, but is not alerted again. */
  markSeen(sender: number, id: number): void {
    const help = this.open.get(appMessageKey({ sender, id }));
    if (!help || help.seen) return;
    help.seen = true;
    this.emit('change', this.all);
  }

  /** The hunter closed it: it leaves the list, and is not brought back or alerted again. */
  dismiss(sender: number, id: number): void {
    if (!this.close({ sender, id })) return;
    this.emit('change', this.all);
  }

  /** Keeps `response` as that person's answer when it is their latest. */
  protected answered(help: HeardHelp, response: HelpResponse): void {
    const next = withLatestAnswer(help.responses ?? [], response);
    if (!next) return;
    help.responses = next;
    this.emit('change', this.all);
  }

  /** The asker ended `help` (HelpEnded or check-out): no more alerting, our answer stops. */
  protected end(help: HeardHelp): boolean {
    if (help.endedAt !== undefined) return false;
    this.replies.stop(help);
    help.endedAt = this.ctx.now();
    help.seen = true;
    return true;
  }

  protected add(help: HeardHelp): void {
    const key = appMessageKey(help);
    // Heard again on a new radio link (its de-duplication starts afresh): still one alert.
    if (this.open.has(key) || this.closed.has(key)) return;
    this.open.set(key, help);
    this.emit('change', this.all);
  }

  /** A copy's pin and when its fix was taken (as of the copy's time, else now, less its age). */
  protected pinOf(m: HelpRequest): Pick<HeardHelp, 'pin' | 'pinAt'> {
    if (!m.pin) return {};
    const sentAt = m.time ? m.time * SECOND_MS : this.ctx.now();
    return { pin: m.pin, pinAt: sentAt - (m.pinAge ?? 0) * SECOND_MS };
  }

  /**
   * Another copy of a request open here: its pin replaces ours when its fix is fresher. Nothing
   * else changes (still one alert, seen or not). False when the request is not open here.
   */
  protected freshenPin(m: HelpRequest): boolean {
    if (m.sender === this.ctx.client.myNodeNum) return false;
    const help = this.open.get(appMessageKey(m));
    if (!help) return false;
    const { pin, pinAt } = this.pinOf(m);
    if (pin && pinAt !== undefined && (!help.pin || pinAt > (help.pinAt ?? 0))) {
      Object.assign(help, { pin, pinAt });
      this.emit('change', this.all);
    }
    return true;
  }

  /** Remembers when the asker ended `ref`, a request not held here, until `restore` (bounded). */
  protected endedEarlyAt(ref: HelpRef, at: number): void {
    this.endedEarly.set(appMessageKey(ref), at);
    if (this.endedEarly.size <= KEPT_SAFETY_RECORDS) return;
    const [oldest] = this.endedEarly.keys();
    this.endedEarly.delete(oldest!);
  }

  /** Puts the open requests back in order, oldest first (a request heard live keeps its place). */
  protected sortOpen(): void {
    const sorted = [...this.open].sort(([, a], [, b]) => a.heardAt - b.heardAt);
    this.open.clear();
    for (const [key, help] of sorted) this.open.set(key, help);
  }

  /** Marks it closed; false if it already was. */
  protected close(ref: HelpRef): boolean {
    const key = appMessageKey(ref);
    if (this.closed.has(key)) return false;
    this.replies.stop(ref);
    this.closed.set(key, { sender: ref.sender, id: ref.id });
    this.open.delete(key);
    return true;
  }
}
