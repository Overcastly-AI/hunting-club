// The Operator area's words: a plain module, so the job tests (e2e/) read them without the page.
import { ADMIN_PAGES } from '@huntclub/shared/app';

/** The Operator area's words (the product owner's own views; read-only). */
export const OPERATOR_COPY = {
  title: ADMIN_PAGES.operator,
  description: 'What only the product owner sees. Nothing here changes a club.',
  messages: 'Contact messages',
  messagesNote: 'Sent from the contact page on the site, newest first. Reply by email.',
  emptyTitle: 'No contact messages yet',
  empty: 'When someone writes from the contact page, their message lands here.',
  older: 'Show older messages',
  loadingOlder: 'Loading older messages…',
} as const;
