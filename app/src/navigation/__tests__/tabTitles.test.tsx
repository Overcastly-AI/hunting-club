// Each tab's screen is titled with the tab's own word (UI review 2026-12-03: the Club tab opened
// a screen titled Party). The word has one source, TABS.
import { render, screen } from '@testing-library/react-native';

import PartyScreen from '../../app/(tabs)/party';
import { TABS, tabTitle } from '../tabs';

// The screen's sections have their own tests; this one is about the title.
jest.mock('../../about/AboutSection', () => ({ AboutSection: () => null }));
jest.mock('../../club/ClubSection', () => ({ ClubSection: () => null }));
jest.mock('../../harvest/HarvestList', () => ({ HarvestList: () => null }));
jest.mock('../../party/PartyQr', () => ({ PartyQr: () => null }));
jest.mock('../../profile/NamePrompt', () => ({ YourNameSection: () => null }));
jest.mock('../../radio/ui/RadioStatus', () => ({ RadioStatus: () => null }));
jest.mock('../../safety/components/SafetyNote', () => ({ SafetyNote: () => null }));
jest.mock('../../settings/ThemeSection', () => ({ ThemeSection: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

describe('tab titles', () => {
  it("gives each tab's word from TABS", () => {
    for (const { name, title } of TABS) expect(tabTitle(name)).toBe(title);
  });

  it('titles the Club tab’s screen Club, the word on its tab', async () => {
    await render(<PartyScreen />);
    expect(screen.getByRole('header', { name: tabTitle('party') })).toBeTruthy();
    expect(tabTitle('party')).toBe('Club');
    expect(screen.queryByRole('header', { name: 'Party' })).toBeNull();
    // No Party subtitle under it (UI review 2026-12-04): the groups say what is here.
    expect(screen.queryByText(/Party QR code to hunt together/)).toBeNull();
  });
});
