// A shared harvest's card in chat: a pin for one sent with its place, the zone's mark (no pin)
// for one from a hunter sharing zone only (docs/SPEC.md "Location privacy").
import { render, screen } from '@testing-library/react-native';
import { MapPin, Pentagon } from 'lucide-react-native';

import { CHAT_DALE as DALE } from '../../test-utils/chatFixtures';
import { iconsOf } from '../../test-utils/icons';
import { NOW } from '../../test-utils/mapFixtures';
import { SystemCard } from '../components';
import { chatItemId, groupConversation, type ChatItem } from '../model';

const harvest = (over: Partial<Extract<ChatItem, { kind: 'system' }>> = {}) =>
  ({
    kind: 'system',
    id: chatItemId('system', DALE, 3),
    messageId: 3,
    from: DALE,
    conversation: groupConversation('club'),
    event: 'harvest',
    fromName: 'Dale',
    at: NOW,
    text: 'Dale shared a harvest: Deer',
    ...over,
  }) as Extract<ChatItem, { kind: 'system' }>;

describe('SystemCard for a shared harvest', () => {
  it('shows a pin for a harvest shared under Exact', async () => {
    await render(<SystemCard item={harvest()} />);
    expect(iconsOf(screen.root!, MapPin)).toHaveLength(1);
    expect(iconsOf(screen.root!, Pentagon)).toHaveLength(0);
  });

  it('shows the zone, with no pin, for a zone-only harvest', async () => {
    await render(
      <SystemCard
        item={harvest({ text: 'Dale shared a harvest: Deer · Creek Bottom', zoneOnly: true })}
      />,
    );
    expect(screen.getByText(/Dale shared a harvest: Deer · Creek Bottom/)).toBeTruthy();
    expect(iconsOf(screen.root!, MapPin)).toHaveLength(0);
    expect(iconsOf(screen.root!, Pentagon)).toHaveLength(1);
  });
});
