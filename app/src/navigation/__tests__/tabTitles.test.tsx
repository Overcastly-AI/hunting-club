// Each tab's screen is titled with the tab's own word (UI review 2026-12-03: the Club tab opened
// a screen titled Party). The word has one source, TABS.
import { render, screen } from '@testing-library/react-native';

import PartyScreen from '../../app/(tabs)/party';
import { SCAN_ROW_LABEL } from '../../party/ScanCodeRow';
import { TABS, tabTitle } from '../tabs';

// The screen's sections have their own tests (Scan a QR code is rendered: it must be here).
jest.mock('../../about/AboutSection', () => ({ AboutSection: () => null }));
jest.mock('../../club/ClubSection', () => ({ ClubSection: () => null }));
jest.mock('../../harvest/HarvestList', () => ({ HarvestList: () => null }));
jest.mock('../../party/PartySection', () => ({ PartySection: () => null }));
jest.mock('../../profile/NamePrompt', () => ({ YourNameSection: () => null }));
jest.mock('../../radio/ui/RadioStatus', () => ({ RadioStatus: () => null }));
jest.mock('../../safety/components/SafetyNote', () => ({ SafetyNote: () => null }));
jest.mock('../../settings/ThemeSection', () => ({ ThemeSection: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock(
  '../../components/QrScanner',
  () => jest.requireActual('../../test-utils/fakeQrScanner').fakeQrScannerModule,
);
jest.mock(
  '../../permissions/camera',
  () => jest.requireActual('../../test-utils/fakeQrScanner').fakeCameraPermissionModule,
);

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

  // Owner, 2026-12-05: "Where do we even find the QR code?" Scanning lives on this tab too.
  it('offers Scan a QR code on the Club tab, for a Party or Club QR code', async () => {
    await render(<PartyScreen />);
    expect(screen.getByRole('button', { name: SCAN_ROW_LABEL })).toBeTruthy();
  });
});
