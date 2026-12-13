import { DISPLAY_NAME_PURPOSE, MEMBER_ACTIONS } from '@huntclub/shared';
import type { ClubApi } from '../api/types';
import { DeleteAccountDialog } from '../components/DeleteAccountDialog';
import { useToast } from '../components/Toasts';
import { NameDialog, YOUR_NAME } from '../pages/YourName';
import type { AccountProps } from './Account';

/** The account menu's and the More sheet's dialogs: Delete account, and Your name. */
export function AccountDialogs(props: {
  api: ClubApi;
  me: AccountProps['me'];
  deleteOpen: boolean;
  onDeleteOpenChange: (open: boolean) => void;
  /** The account was deleted: sign out, saying so. */
  onAccountDeleted: () => void;
  nameOpen: boolean;
  onNameOpenChange: (open: boolean) => void;
}) {
  const { me } = props;
  const toast = useToast();
  return (
    <>
      <DeleteAccountDialog
        api={props.api}
        open={props.deleteOpen}
        onOpenChange={props.onDeleteOpenChange}
        onDeleted={props.onAccountDeleted}
      />
      <NameDialog
        open={props.nameOpen}
        onOpenChange={props.onNameOpenChange}
        title={YOUR_NAME.title}
        description={DISPLAY_NAME_PURPOSE}
        initial={me ? { displayName: me.displayName, initials: me.initials } : undefined}
        onSave={async (profile) => {
          await props.api.updateMyProfile(profile); // the account menu loads again
          toast({ tone: 'success', title: MEMBER_ACTIONS.nameSaved });
        }}
      />
    </>
  );
}
