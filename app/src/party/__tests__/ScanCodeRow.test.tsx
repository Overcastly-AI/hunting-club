import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useContext } from 'react';
import { Text } from 'react-native';

import { JOIN_ROUTE } from '../../club/routes';
import { ensureCameraPermission } from '../../permissions/camera';
import { clubJoinUrl, partyJoinUrl } from '../../test-utils/fakeClubApi';
import { scanWith } from '../../test-utils/fakeQrScanner';
import { REMEMBERED_RADIO } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { partyCopy } from '../copy';
import { PartyRadioContext } from '../PartyRadio';
import { SCAN_ROW_LABEL, ScanCodeRow } from '../ScanCodeRow';

jest.mock(
  '../../components/QrScanner',
  () => jest.requireActual('../../test-utils/fakeQrScanner').fakeQrScannerModule,
);
jest.mock(
  '../../permissions/camera',
  () => jest.requireActual('../../test-utils/fakeQrScanner').fakeCameraPermissionModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

// Simulated time: the radio link, provisioning and party discovery never wait on the clock.
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.mocked(router.push).mockClear();
});

const copy = partyCopy.scan;

const LINK_UP = 'party service up';
/** Says when the radio link (and so the party service) is up. */
function LinkUp() {
  return useContext(PartyRadioContext) ? <Text>{LINK_UP}</Text> : null;
}

async function renderRow(withRadio = true) {
  const rendered = await renderWithRadio(
    <>
      <LinkUp />
      <ScanCodeRow />
    </>,
    {
      ...(withRadio ? { remembered: REMEMBERED_RADIO } : {}),
      services: { partyConfig: { discoveryMs: 0 } },
    },
  );
  if (withRadio) await screen.findByText(LINK_UP);
  return rendered;
}

describe('ScanCodeRow (Club tab)', () => {
  it('joins the party from a friend’s Party QR code', async () => {
    const { radio } = await renderRow();
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());

    expect(await screen.findByText(copy.joined)).toBeTruthy();
    expect(radio.adminLog.length).toBeGreaterThan(0); // the radio got the party channel
    expect(router.push).not.toHaveBeenCalled();
  });

  it('opens club join for a Club QR code, with no radio and no internet', async () => {
    await renderRow(false);
    const link = clubJoinUrl();
    await scanWith(SCAN_ROW_LABEL, link);

    expect(router.push).toHaveBeenCalledWith({ pathname: JOIN_ROUTE, params: { link } });
  });

  it('asks for a radio before joining a party', async () => {
    await renderRow(false);
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());
    expect(await screen.findByText(copy.needsRadio)).toBeTruthy();
  });

  it('explains a code that is not a Hunt Club code', async () => {
    await renderRow();
    await scanWith(SCAN_ROW_LABEL, 'https://example.com/menu');
    expect(await screen.findByText(copy.notACode)).toBeTruthy();
  });

  it('opens no camera when the camera is refused', async () => {
    jest.mocked(ensureCameraPermission).mockResolvedValueOnce(false);
    await renderRow();
    await fireEvent.press(screen.getByRole('button', { name: SCAN_ROW_LABEL }));

    expect(ensureCameraPermission).toHaveBeenCalled();
    expect(screen.queryByText(copy.hint)).toBeNull();
    expect(screen.getByRole('button', { name: SCAN_ROW_LABEL })).toBeEnabled();
  });
});
