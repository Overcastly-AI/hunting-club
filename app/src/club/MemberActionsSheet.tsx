import {
  formatShortDate,
  GUEST_PASS_DEFAULT_DAYS,
  GUEST_PASS_LENGTHS,
  guestPassEndOf,
  guestPassLastDay,
  lastAdminBlock,
  MEMBER_ACTIONS,
  MEMBER_ROLES,
  type MemberRole,
} from '@huntclub/shared';
import {
  Radio,
  ShieldUser,
  UserRoundMinus,
  UserRoundPen,
  type LucideIcon,
} from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { NameForm } from '../profile/ProfileFields';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, RadioGroup, RadioGroupItem, Sheet } from '../ui';
import { type ClubCallOutcome, useClub } from './ClubProvider';
import { clubCopy } from './copy';
import type { LocalMember } from './members';

const copy = clubCopy.members;

/** Which page of the sheet shows: the member's actions, or one action's own page. */
type Step = 'menu' | 'role' | 'name' | 'remove';

/** What the Members screen says once an action went through. */
export type MemberActionDone = { title: string; detail?: string };

/**
 * A club admin's actions for one member (UI Director A09, A10; the web Roster's, in the same
 * shared words): Change role (Admin, Member or Guest, a guest's pass a length within the shared
 * one-year rule), Edit name (the app's one name form) and Remove from club, after a confirm that
 * names them. The club's last admin can be neither demoted nor removed: the sheet says why. Every
 * action needs signal and says so plainly when there is none. Radio signal opens the member's
 * signal, as a member's row does.
 */
export function MemberActionsSheet({
  clubId,
  member,
  roster,
  onSignal,
  onDone,
  onClose,
}: {
  clubId: string;
  member: LocalMember;
  roster: readonly LocalMember[];
  /** Opens the member's radio signal (when this radio has heard theirs). */
  onSignal?: (() => void) | undefined;
  onDone: (done: MemberActionDone) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { setMemberAccess, renameMember, removeMember } = useClub();
  const [step, setStep] = useState<Step>('menu');
  const [role, setRole] = useState<MemberRole>(member.role);
  const [passDays, setPassDays] = useState<number>(GUEST_PASS_DEFAULT_DAYS);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const name = member.displayName;

  /** Runs one action once at a time; a refusal or no signal stays on the page, said plainly. */
  const run = async (call: () => Promise<ClubCallOutcome>, done: MemberActionDone) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    const outcome = await call();
    busyRef.current = false;
    setBusy(false);
    if (outcome.status === 'saved') onDone(done);
    else setProblem(outcome.status === 'offline' ? MEMBER_ACTIONS.offline : outcome.reason);
  };
  const go = (next: Step) => {
    setProblem(null);
    setStep(next);
  };
  const close = () => {
    if (!busy) onClose();
  };

  const roleBlock = lastAdminBlock(roster, member, { kind: 'role', role });
  const removeBlock = lastAdminBlock(roster, member, { kind: 'remove' });
  const saveRole = () =>
    run(
      () =>
        setMemberAccess(
          clubId,
          member.userId,
          role === 'guest'
            ? { role, expiresAt: guestPassEndOf(guestPassLastDay(passDays, now)) }
            : { role },
        ),
      { title: MEMBER_ACTIONS.roleChanged, detail: MEMBER_ACTIONS.nowRole(name, role) },
    );
  const remove = () =>
    run(() => removeMember(clubId, member.userId), {
      title: MEMBER_ACTIONS.removed,
      detail: MEMBER_ACTIONS.offRoster(name),
    });

  const problemAlert = problem ? (
    <Alert variant="warning" live>
      {problem}
    </Alert>
  ) : null;
  const back = (
    <Button variant="outline" label={copy.back} disabled={busy} onPress={() => go('menu')} />
  );

  if (step === 'role')
    return (
      <Sheet
        visible
        title={MEMBER_ACTIONS.roleTitle(name)}
        description={MEMBER_ACTIONS.roles[member.role]}
        onClose={close}
        footer={
          <View style={styles.actions}>
            <Button
              label={busy ? MEMBER_ACTIONS.savingRole : MEMBER_ACTIONS.saveRole}
              loading={busy}
              disabled={roleBlock !== null}
              onPress={() => void saveRole()}
            />
            {back}
          </View>
        }
      >
        <View style={styles.body}>
          <RadioGroup<MemberRole> value={role} onValueChange={setRole}>
            {MEMBER_ROLES.map((option) => (
              <RadioGroupItem
                key={option}
                value={option}
                label={MEMBER_ACTIONS.roles[option]}
                detail={MEMBER_ACTIONS.roleHints[option]}
                disabled={busy}
              />
            ))}
          </RadioGroup>
          {roleBlock ? (
            <Alert variant="warning" live>
              {roleBlock}
            </Alert>
          ) : null}
          {role === 'guest' ? (
            <View style={styles.body}>
              <Text style={styles.label} accessibilityRole="header">
                {MEMBER_ACTIONS.passEnds}
              </Text>
              <RadioGroup<number> value={passDays} onValueChange={setPassDays}>
                {GUEST_PASS_LENGTHS.map(({ days, label }) => (
                  <RadioGroupItem
                    key={days}
                    value={days}
                    label={label}
                    detail={copy.passUntil(
                      formatShortDate(new Date(guestPassEndOf(guestPassLastDay(days, now)))),
                    )}
                    disabled={busy}
                  />
                ))}
              </RadioGroup>
            </View>
          ) : null}
          {problemAlert}
        </View>
      </Sheet>
    );

  if (step === 'name')
    return (
      <Sheet
        visible
        title={MEMBER_ACTIONS.nameTitle(name)}
        description={MEMBER_ACTIONS.nameHelp}
        onClose={close}
        footer={back}
      >
        <View style={styles.body}>
          <NameForm
            initial={{ displayName: member.displayName, initials: member.initials }}
            saveLabel={busy ? MEMBER_ACTIONS.savingName : MEMBER_ACTIONS.saveName}
            onSave={(profile) =>
              void run(() => renameMember(clubId, member.userId, profile), {
                title: MEMBER_ACTIONS.nameSaved,
              })
            }
          />
          {problemAlert}
        </View>
      </Sheet>
    );

  if (step === 'remove')
    return (
      <Sheet
        visible
        title={MEMBER_ACTIONS.removeTitle(name)}
        onClose={close}
        footer={
          <View style={styles.actions}>
            <Button
              variant="destructive"
              icon={UserRoundMinus}
              label={busy ? MEMBER_ACTIONS.removing : MEMBER_ACTIONS.remove}
              loading={busy}
              disabled={removeBlock !== null}
              onPress={() => void remove()}
            />
            <Button
              variant="outline"
              label={MEMBER_ACTIONS.keep}
              disabled={busy}
              onPress={() => go('menu')}
            />
          </View>
        }
      >
        <View style={styles.body}>
          {MEMBER_ACTIONS.removeEffects.map((effect) => (
            <Text key={effect} style={styles.effect}>
              {`• ${effect}`}
            </Text>
          ))}
          {removeBlock ? (
            <Alert variant="warning" live>
              {removeBlock}
            </Alert>
          ) : null}
          {problemAlert}
        </View>
      </Sheet>
    );

  const actions: { step: Step; label: string; icon: LucideIcon }[] = [
    { step: 'role', label: MEMBER_ACTIONS.changeRole, icon: ShieldUser },
    { step: 'name', label: MEMBER_ACTIONS.editName, icon: UserRoundPen },
  ];
  return (
    <Sheet visible title={name} description={MEMBER_ACTIONS.roles[member.role]} onClose={close}>
      <View style={styles.body}>
        {onSignal ? (
          <Button variant="outline" size="lg" icon={Radio} label={copy.signal} onPress={onSignal} />
        ) : null}
        {actions.map((action) => (
          <Button
            key={action.step}
            variant="outline"
            size="lg"
            icon={action.icon}
            label={action.label}
            onPress={() => go(action.step)}
          />
        ))}
        <Button
          variant="outline"
          size="lg"
          icon={UserRoundMinus}
          iconColor="destructive"
          label={MEMBER_ACTIONS.remove}
          onPress={() => go('remove')}
        />
        <Text style={styles.note}>{MEMBER_ACTIONS.needsSignal}</Text>
      </View>
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { gap: spacing[3] },
  actions: { gap: spacing[2] },
  label: { ...uiText('label'), color: ui.colors.foreground },
  effect: { ...uiText('body'), color: ui.colors.foreground },
  note: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
