import {
  formatShortDate,
  GUEST_PASS_LENGTHS,
  guestPassEndOf,
  guestPassLastDay,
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
import { Text, View } from 'react-native';

import { NameForm } from '../profile/ProfileFields';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Alert, Button, RadioGroup, RadioGroupItem, Sheet } from '../ui';
import { clubCopy } from './copy';
import type { LocalMember } from './members';
import type { MemberActions, MemberActionStep } from './useMemberActions';

const copy = clubCopy.members;

/** What every page of the member's actions sheet draws from. */
interface PageProps {
  member: LocalMember;
  actions: MemberActions;
}

/** A refusal or no signal, said plainly on the page it happened on. */
function Problem({ problem }: { problem: string | null }) {
  return problem ? (
    <Alert variant="warning" live>
      {problem}
    </Alert>
  ) : null;
}

/** Back to the member's actions. */
function Back({ actions }: { actions: MemberActions }) {
  return (
    <Button
      variant="outline"
      label={copy.back}
      disabled={actions.busy}
      onPress={() => actions.go('menu')}
    />
  );
}

/** A guest pass's length, each with the day it ends. */
function PassLengths({ actions }: { actions: MemberActions }) {
  const styles = useStyles();
  const { passDays, setPassDays, now, busy } = actions;
  return (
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
  );
}

/** Change role: Admin, Member or Guest, a guest's pass a length within the one-year rule. */
export function RolePage({ member, actions }: PageProps) {
  const styles = useStyles();
  const { busy, role, setRole, roleBlock } = actions;
  return (
    <Sheet
      visible
      title={MEMBER_ACTIONS.roleTitle(member.displayName)}
      description={MEMBER_ACTIONS.roles[member.role]}
      onClose={actions.close}
      footer={
        <View style={styles.actions}>
          <Button
            label={busy ? MEMBER_ACTIONS.savingRole : MEMBER_ACTIONS.saveRole}
            loading={busy}
            disabled={roleBlock !== null}
            onPress={() => void actions.saveRole()}
          />
          <Back actions={actions} />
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
        <Problem problem={roleBlock} />
        {role === 'guest' ? <PassLengths actions={actions} /> : null}
        <Problem problem={actions.problem} />
      </View>
    </Sheet>
  );
}

/** Edit name, in the app's one name form. */
export function NamePage({ member, actions }: PageProps) {
  const styles = useStyles();
  return (
    <Sheet
      visible
      title={MEMBER_ACTIONS.nameTitle(member.displayName)}
      description={MEMBER_ACTIONS.nameHelp}
      onClose={actions.close}
      footer={<Back actions={actions} />}
    >
      <View style={styles.body}>
        <NameForm
          initial={{ displayName: member.displayName, initials: member.initials }}
          saveLabel={actions.busy ? MEMBER_ACTIONS.savingName : MEMBER_ACTIONS.saveName}
          onSave={(profile) => void actions.rename(profile)}
        />
        <Problem problem={actions.problem} />
      </View>
    </Sheet>
  );
}

/** Remove from club, after a confirm that names them and says what it does. */
export function RemovePage({ member, actions }: PageProps) {
  const styles = useStyles();
  const { busy, removeBlock } = actions;
  return (
    <Sheet
      visible
      title={MEMBER_ACTIONS.removeTitle(member.displayName)}
      onClose={actions.close}
      footer={
        <View style={styles.actions}>
          <Button
            variant="destructive"
            icon={UserRoundMinus}
            label={busy ? MEMBER_ACTIONS.removing : MEMBER_ACTIONS.remove}
            loading={busy}
            disabled={removeBlock !== null}
            onPress={() => void actions.remove()}
          />
          <Button
            variant="outline"
            label={MEMBER_ACTIONS.keep}
            disabled={busy}
            onPress={() => actions.go('menu')}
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
        <Problem problem={removeBlock} />
        <Problem problem={actions.problem} />
      </View>
    </Sheet>
  );
}

const MENU: { step: MemberActionStep; label: string; icon: LucideIcon }[] = [
  { step: 'role', label: MEMBER_ACTIONS.changeRole, icon: ShieldUser },
  { step: 'name', label: MEMBER_ACTIONS.editName, icon: UserRoundPen },
];

/** The member's actions: Radio signal (when heard), Change role, Edit name, Remove from club. */
export function MenuPage({
  member,
  actions,
  onSignal,
}: PageProps & { onSignal?: (() => void) | undefined }) {
  const styles = useStyles();
  return (
    <Sheet
      visible
      title={member.displayName}
      description={MEMBER_ACTIONS.roles[member.role]}
      onClose={actions.close}
    >
      <View style={styles.body}>
        {onSignal ? (
          <Button variant="outline" size="lg" icon={Radio} label={copy.signal} onPress={onSignal} />
        ) : null}
        {MENU.map((action) => (
          <Button
            key={action.step}
            variant="outline"
            size="lg"
            icon={action.icon}
            label={action.label}
            onPress={() => actions.go(action.step)}
          />
        ))}
        <Button
          variant="outline"
          size="lg"
          icon={UserRoundMinus}
          iconColor="destructive"
          label={MEMBER_ACTIONS.remove}
          onPress={() => actions.go('remove')}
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
