// Sample invite links for the job tests: the https link /join opens for a party invite and for a
// club invite. ./global-setup.ts makes them once (./make-invites.ts) and passes them in this env.
export const SAMPLE_INVITES_ENV = 'E2E_SAMPLE_INVITES';

type InviteKind = 'party' | 'club';

const sampleInvites = (): Record<InviteKind, string> => {
  const json = process.env[SAMPLE_INVITES_ENV];
  if (!json) throw new Error(`${SAMPLE_INVITES_ENV} is unset: run through playwright.config.ts`);
  return JSON.parse(json) as Record<InviteKind, string>;
};

/** An invite's fragment (`#cs=…`), as /join gets it. */
export const inviteFragment = (kind: InviteKind) => {
  const url = sampleInvites()[kind];
  return url.slice(url.indexOf('#'));
};
