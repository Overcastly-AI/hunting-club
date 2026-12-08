import { useEffect, useRef } from 'react';

import { chatStore } from '../chat/chatStore';
import { nodePosition } from '../map/meshMapData';
import { openAppUrl } from '../navigation/openAppUrl';
import { alertStore } from '../safety/alertStore';
import { useSafetyRadio } from '../safety/hooks';
import {
  connectAlertNotices,
  connectChatNotices,
  connectHelpNoticeWithdrawal,
  connectNoticeTaps,
  connectStillOutNotices,
} from './connect';

/**
 * Mounted once over the tabs, beside SafetyLayer and ChatConnector: while the hunter is away from
 * the app (in the background or the phone locked), others' Ask for a Hand and overdue alerts, our
 * own "Still out?", and party and direct texts reach them as the phone's own notifications. An Ask
 * for a Hand heard while the app is on screen gets one short buzz instead. An Ask for a Hand's
 * notice is taken back when the hunter answers it in the app or it ends. No push server: everything comes from the radio,
 * so it works with no internet.
 */
export function NoticeConnector() {
  const radio = useSafetyRadio();
  // Where we are, for "0.4 mi NE" (read when a notice is posted).
  const radioRef = useRef(radio);
  useEffect(() => {
    radioRef.current = radio;
  }, [radio]);

  useEffect(() => connectNoticeTaps(openAppUrl), []);
  useEffect(
    () =>
      connectAlertNotices(alertStore, () => {
        const r = radioRef.current;
        const mine = r ? r.client.nodes.get(r.client.myNodeNum) : undefined;
        return mine ? nodePosition(mine) : undefined;
      }),
    [],
  );
  useEffect(
    () => (radio ? connectStillOutNotices(radio.overdue, radio.audience) : undefined),
    [radio],
  );
  useEffect(() => (radio ? connectHelpNoticeWithdrawal(radio.helpInbox) : undefined), [radio]);
  useEffect(() => connectChatNotices(chatStore), []);
  return null;
}
