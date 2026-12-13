import { MenuPage, NamePage, RemovePage, RolePage } from './MemberActionPages';
import { type MemberActionsTarget, useMemberActions } from './useMemberActions';

export type { MemberActionDone } from './useMemberActions';

/**
 * A club admin's actions for one member (UI Director A09, A10; the web Roster's, in the same
 * shared words): Change role (Admin, Member or Guest, a guest's pass a length within the shared
 * one-year rule), Edit name (the app's one name form) and Remove from club, after a confirm that
 * names them. The club's last admin can be neither demoted nor removed: the sheet says why. Every
 * action needs signal and says so plainly when there is none. Radio signal opens the member's
 * signal, as a member's row does.
 */
export function MemberActionsSheet({
  onSignal,
  ...target
}: MemberActionsTarget & {
  /** Opens the member's radio signal (when this radio has heard theirs). */
  onSignal?: (() => void) | undefined;
}) {
  const actions = useMemberActions(target);
  const page = { member: target.member, actions };
  if (actions.step === 'role') return <RolePage {...page} />;
  if (actions.step === 'name') return <NamePage {...page} />;
  if (actions.step === 'remove') return <RemovePage {...page} />;
  return <MenuPage {...page} onSignal={onSignal} />;
}
