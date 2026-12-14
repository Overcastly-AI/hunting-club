import { CLUB_SETTINGS, DELETE_CLUB, LEAVE_CLUB } from '@huntclub/shared';
import { DoorOpen, Trash2 } from 'lucide-react-native';
import { useState } from 'react';

import { ListGroup, ListRow, ListRowIcon } from '../ui';
import { DeleteClubSheet, LeaveClubSheet } from './ClubEndSheets';
import type { LocalClub } from './store';

/**
 * The danger zone, last: Leave club (everyone) and Delete club (admins), rows that each open
 * their confirm sheet (ClubEndSheets). Both need signal, and say so. Done, the screen closes.
 */
export function DangerZone({
  club,
  admin,
  onEnded,
}: {
  club: LocalClub;
  admin: boolean;
  onEnded: () => void;
}) {
  const [open, setOpen] = useState<'leave' | 'delete' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <ListGroup title={CLUB_SETTINGS.dangerZone}>
        <ListRow
          key="leave"
          leading={<ListRowIcon icon={DoorOpen} />}
          title={LEAVE_CLUB.action}
          detail={LEAVE_CLUB.hint}
          accessibilityLabel={`${LEAVE_CLUB.action}. ${LEAVE_CLUB.hint}`}
          onPress={() => setOpen('leave')}
        />
        {admin ? (
          <ListRow
            key="delete"
            leading={<ListRowIcon icon={Trash2} />}
            title={DELETE_CLUB.action}
            detail={DELETE_CLUB.hint}
            accessibilityLabel={`${DELETE_CLUB.action}. ${DELETE_CLUB.hint}`}
            onPress={() => setOpen('delete')}
          />
        ) : null}
      </ListGroup>
      <LeaveClubSheet club={club} visible={open === 'leave'} onClose={close} onDone={onEnded} />
      {admin ? (
        <DeleteClubSheet club={club} visible={open === 'delete'} onClose={close} onDone={onEnded} />
      ) : null}
    </>
  );
}
