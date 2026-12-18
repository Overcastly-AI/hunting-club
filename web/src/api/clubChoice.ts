// The club every admin call is about (adminApi): chosen in the club switcher and kept on this
// device while the account is still in it, else the first club the signed-in person administers,
// else their first club (GET /me/clubs).
import {
  chooseClub,
  isNoClubAccess,
  type ClubApiClient,
  type ClubSession,
  type Member,
  type MyClub,
} from '@huntclub/shared';
import { readClubChoice, writeClubChoice } from './clubChoiceStore';
import { AdminOnlyError, NoClubAccessError, NoClubError } from './types';

const administers = (m: MyClub) => m.membership.role === 'admin';

/**
 * The choice is keyed to the signed-in account (the session's Cognito sub), so after a sign-out
 * another account never inherits it; `forget` drops it. A no_club_access refusal drops the choice
 * and falls back to the account's other clubs (NoClubAccessError when it has none).
 */
export class ClubChoice {
  private lookup: { userId: string | undefined; clubId: Promise<string | null> } | undefined;
  /** The club every call is about, once known. */
  shown: string | null = null;
  /** The signed-in person's membership per club, as GET /me/clubs (or their own update) gave it. */
  readonly memberships = new Map<string, Member>();
  /** The account's clubs as GET /me/clubs last listed them (the switcher's list offline). */
  listed: { userId: string | undefined; mine: readonly MyClub[] } | undefined;

  /**
   * `forgetReads` drops what the club service answered (clubReads) whenever the club or the
   * account changes: a switch, a new club, a refusal, sign-out, another account.
   */
  constructor(
    private readonly client: ClubApiClient,
    private readonly session?: Pick<ClubSession, 'user'>,
    private readonly forgetReads: () => void = () => undefined,
  ) {}

  readonly currentUser = async () => (await this.session?.user())?.userId;

  rememberMine(userId: string | undefined, mine: readonly MyClub[]) {
    this.listed = { userId, mine };
    for (const m of mine) this.memberships.set(m.club.id, m.membership);
  }

  /** Works with `clubId` from now on, and keeps the choice on this device. */
  choose(userId: string | undefined, clubId: string) {
    writeClubChoice({ userId, clubId });
    this.forgetReads();
    this.shown = clubId;
    this.lookup = { userId, clubId: Promise.resolve(clubId) };
  }

  forget() {
    writeClubChoice(null);
    this.forgetReads();
    this.shown = null;
    this.lookup = undefined;
    this.listed = undefined;
    this.memberships.clear();
  }

  async myClubId(): Promise<string | null> {
    const userId = await this.currentUser();
    if (!this.lookup || this.lookup.userId !== userId) {
      if (this.lookup) this.forgetReads(); // another account: nothing the last one read
      const clubId: Promise<string | null> = this.client.listMyClubs().then(
        (mine) => this.chooseFrom(userId, mine),
        (error: unknown) => {
          if (this.lookup?.clubId === clubId) this.lookup = undefined; // try again next time (e.g. back online)
          throw error;
        },
      );
      this.lookup = { userId, clubId };
    }
    return this.lookup.clubId;
  }

  /** The club to work with from the account's clubs (`mine`), as the lookup answers it. */
  private chooseFrom(userId: string | undefined, mine: readonly MyClub[]): string | null {
    this.rememberMine(userId, mine);
    const stored = readClubChoice();
    const choice = chooseClub(mine, userId, stored, administers);
    // A choice made on this device stays kept; one no longer this account's goes. The
    // account's first club is not written down, so the pages' cache keys (queryKey) stay
    // the same until someone switches.
    if (stored && (stored.userId !== userId || stored.clubId !== choice?.clubId))
      writeClubChoice(null);
    this.shown = choice?.clubId ?? null;
    return this.shown;
  }

  /**
   * Runs `call` on the chosen club. When the club API says the account is not (or no longer) in
   * it (isNoClubAccess) the choice is dropped; a read (`retry`) then runs again on the account's
   * own club, if it has one. A change never moves to another club. Any other refusal (a member
   * refused an admin's rule: `forbidden`) is the call's own error and the club stays chosen.
   */
  async onClub<T>(id: string, call: (clubId: string) => Promise<T>, retry = true): Promise<T> {
    try {
      return await call(id);
    } catch (error) {
      if (!isNoClubAccess(error)) throw error;
      this.forget();
      const next = retry ? await this.myClubId() : null;
      if (!next || next === id) {
        this.forget();
        throw new NoClubAccessError();
      }
      return call(next);
    }
  }

  async withClub<T>(call: (clubId: string) => Promise<T>, retry = true): Promise<T> {
    const id = await this.myClubId();
    if (!id) throw new NoClubError();
    return this.onClub(id, call, retry);
  }

  /**
   * A read only the club's admins may make (its plan, its invites): AdminOnlyError, with no call,
   * when the account is known to be in the club as something else.
   */
  async adminRead<T>(call: (clubId: string) => Promise<T>): Promise<T> {
    const id = await this.myClubId();
    const role = id ? this.memberships.get(id)?.role : undefined;
    if (role !== undefined && role !== 'admin') throw new AdminOnlyError();
    return this.withClub(call);
  }

  /** A change (property, stand, zone, invite, map pack, Checkout, billing portal): never retried on another club. */
  changeClub<T>(call: (clubId: string) => Promise<T>) {
    return this.withClub(call, false);
  }

  /** A member as the club service saved them: kept when it is the signed-in person (the account menu). */
  async remember(member: Member) {
    if (member.userId === (await this.currentUser())) this.memberships.set(member.clubId, member);
    return member;
  }
}
