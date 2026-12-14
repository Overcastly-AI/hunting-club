import { lastAdminBlock, MEMBER_ACTIONS } from '@huntclub/shared';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@huntclub/ui/components/alert-dialog';
import { BusyButton } from '../components/BusyButton';
import { FormError } from '../components/FormError';
import { useToast } from '../components/Toasts';
import { useBusyAction } from '../components/useBusyAction';
import { ChangeRoleDialog } from './ChangeRoleDialog';
import {
  MemberSheet,
  memberProblem,
  REMOVE,
  type MemberAction,
  type MemberActionsProps,
  type MemberDialogProps,
} from './rosterActions';
import { NameDialog, type NameFormWords } from './YourName';

/** The sheet and the dialog the admin opened (at most one dialog at a time). */
export function MemberActions(props: MemberActionsProps) {
  const { action } = props;
  // The dialog's member stays while it closes; the sheet closes when a dialog opens over it.
  const at = (kind: MemberAction['kind']) => (action?.kind === kind ? action.member : null);
  return (
    <>
      <MemberSheet
        member={at('sheet')}
        me={props.me}
        noRadio={props.noRadio}
        onOpen={props.onOpen}
        onClose={props.onClose}
      />
      <ChangeRoleDialog {...props} member={at('role')} />
      <EditNameDialog {...props} member={at('name')} />
      <RemoveMemberDialog {...props} member={at('remove')} />
    </>
  );
}

/** Edit name's words: the member's name and initials, not "your". */
const MEMBER_NAME_WORDS: NameFormWords = {
  nameLabel: MEMBER_ACTIONS.nameLabel,
  initialsLabel: MEMBER_ACTIONS.initialsLabel,
  save: MEMBER_ACTIONS.saveName,
  saving: MEMBER_ACTIONS.savingName,
  failed: MEMBER_ACTIONS.failed,
};

/** Edit name: the first-run name form (NameForm) in a Dialog, for the member's name. */
function EditNameDialog(props: MemberDialogProps) {
  const { member } = props;
  const toast = useToast();
  return (
    <NameDialog
      open={member !== null}
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      title={member ? MEMBER_ACTIONS.nameTitle(member.displayName) : MEMBER_ACTIONS.editName}
      description={MEMBER_ACTIONS.nameHelp}
      initial={member ? { displayName: member.displayName, initials: member.initials } : undefined}
      words={MEMBER_NAME_WORDS}
      problem={memberProblem(props.onStale)}
      onSave={async (profile) => {
        if (!member) return;
        const saved = await props.api.updateMemberProfile(member.userId, profile);
        props.onChanged(member.userId, saved);
        toast({ tone: 'success', title: MEMBER_ACTIONS.nameSaved });
      }}
    />
  );
}

/**
 * Remove from club (A09): a decision, naming the person and what it does. The club's last admin
 * can't be removed: the dialog says why, and only Keep them is offered.
 */
function RemoveMemberDialog(props: MemberDialogProps) {
  const { member } = props;
  const toast = useToast();
  const { busy, failed, run, dismiss } = useBusyAction();
  const blocked = member ? lastAdminBlock(props.roster, member, { kind: 'remove' }) : null;
  const remove = async () => {
    if (!member || blocked) return;
    await run(async () => {
      await props.api.removeMember(member.userId);
      props.onChanged(member.userId, null);
      toast({
        tone: 'success',
        title: MEMBER_ACTIONS.removed,
        description: MEMBER_ACTIONS.offRoster(member.displayName),
      });
      props.onClose();
    }, memberProblem(props.onStale));
  };
  return (
    <AlertDialog
      open={member !== null}
      onOpenChange={(open) => (open ? undefined : dismiss(props.onClose))}
    >
      <AlertDialogContent className="max-w-dialog">
        {member ? (
          <>
            <RemoveEffects name={member.displayName} />
            <FormError>{blocked ?? failed}</FormError>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>{MEMBER_ACTIONS.keep}</AlertDialogCancel>
              <BusyButton
                variant="destructive"
                busy={busy}
                busyLabel={MEMBER_ACTIONS.removing}
                disabled={blocked !== null}
                icon={<REMOVE.icon aria-hidden />}
                onClick={() => void remove()}
              >
                {MEMBER_ACTIONS.remove}
              </BusyButton>
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** What Remove from club does, named for the person: the first effect under the title, then the rest. */
function RemoveEffects(props: { name: string }) {
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{MEMBER_ACTIONS.removeTitle(props.name)}</AlertDialogTitle>
        <AlertDialogDescription>{MEMBER_ACTIONS.removeEffects[0]}</AlertDialogDescription>
      </AlertDialogHeader>
      <ul className="m-0 grid list-disc gap-2 pl-5 text-body">
        {MEMBER_ACTIONS.removeEffects.slice(1).map((effect) => (
          <li key={effect}>{effect}</li>
        ))}
      </ul>
    </>
  );
}
