// Prints a sample party invite and club invite as JSON (`{ party, club }`, each the https link
// /join opens), from the one join-link builder (@huntclub/mesh). The job tests run it through the
// repo's TypeScript runner (./invites.ts): the mesh codec's protobufs load in plain node, not in
// Playwright's own loader. Sample keys only: never a real club's.
import { channelSetWithKey, encodeJoinUrl, type JoinTarget } from '@huntclub/mesh';

const channelSet = channelSetWithKey(new Uint8Array(32).fill(7));
const targets: Record<'party' | 'club', JoinTarget> = {
  party: { kind: 'party', partyId: 'p-3f9a' },
  club: { kind: 'club', clubId: 'club-1', inviteToken: 'ab'.repeat(32), clubName: 'Oak Ridge' },
};
const links = Object.fromEntries(
  Object.entries(targets).map(([kind, target]) => [
    kind,
    encodeJoinUrl({ channelSet, target }, { form: 'web' }),
  ]),
);
console.log(JSON.stringify(links));
