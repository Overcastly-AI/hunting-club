import type { SelfPromptEvent } from '@huntclub/core';
import { joinMeta } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';

import { chatHref } from '../chat/routes';
import { SEGMENT_LABELS, type ShapeItem, type TextItem } from '../chat/model';
import { shapeSummary } from '../chat/shapes';
import type { Audience } from '../domain/audience';
import type { IncomingAlert } from '../safety/alerts';
import { STILL_OUT, incomingAlertText, stillOutDeadlineText, withNote } from '../safety/wording';
import type { ChannelName } from './channels';

/** Where a safety notice opens: the Map tab, where the full-screen alert or prompt is up. */
export const SAFETY_NOTICE_ROUTE = '/';

/** One notification the phone posts itself. */
export type Notice = {
  /** One per alert or message: a second notice with the same id is never posted. */
  id: string;
  channel: ChannelName;
  title: string;
  body: string;
  /** The app screen a tap opens. */
  url: string;
};

/** A chat message a notice is posted for: someone else's text or shape, to the party or to us. */
export type IncomingChat = TextItem | ShapeItem;

/**
 * Every notice's words, in one table, from the same wording the app shows on screen. Plain and
 * calm: "Dale is asking for a hand", never "SOS", "Emergency" or "911".
 */
export const NOTICES = {
  /** Someone in the party or club asked for a hand, or is overdue. */
  alert: (alert: IncomingAlert, me: LatLon | undefined): Notice => {
    const { title, detail } = incomingAlertText(alert, me);
    return {
      id: alert.key,
      channel: 'safety',
      title,
      body: withNote(detail, alert.note),
      url: SAFETY_NOTICE_ROUTE,
    };
  },
  /** Our own "Still out?" at sunset plus the grace time. */
  stillOut: (prompt: SelfPromptEvent, audience: Audience): Notice => ({
    id: stillOutNoticeId(prompt),
    channel: 'safety',
    title: STILL_OUT,
    body: `Extend or check out. ${stillOutDeadlineText(prompt, audience)}`,
    url: SAFETY_NOTICE_ROUTE,
  }),
  /** A party text or direct message ("Dale · Party" or "Dale"). */
  chat: (item: IncomingChat): Notice => ({
    id: item.id,
    channel: 'chat',
    title: joinMeta([
      item.fromName,
      item.conversation === 'group:party' ? SEGMENT_LABELS.party : undefined,
    ]),
    body: item.kind === 'text' ? item.text : shapeSummary(item.shape),
    url: chatHref(item.conversation, item.id),
  }),
} as const;

/** One "Still out?" notice per deadline, whether handed to the system ahead or posted at the time. */
export const stillOutNoticeId = (prompt: Pick<SelfPromptEvent, 'overdueAt'>) =>
  `still-out:${prompt.overdueAt}`;
