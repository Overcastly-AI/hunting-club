import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { scannedClubLink } from '../../club/openJoinClub';
import { JOIN_ROUTE } from '../../club/routes';
import { JOIN_CONFIRM_CANCEL } from '../../components/JoinConfirmation';
import { ensureCameraPermission } from '../../permissions/camera';
import { clubJoinUrl, clubPartyJoinUrl, partyJoinUrl } from '../../test-utils/joinLinks';
import { scanWith } from '../../test-utils/fakeQrScanner';
import { inClub, inParty, renderParty } from '../../test-utils/partyFixtures';
import { PHONE_OSES, asPhone } from '../../test-utils/platform';
import { RADIO_B } from '../../test-utils/radioFixtures';
import { partyCopy } from '../copy';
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
  jest.restoreAllMocks();
});

const copy = partyCopy.scan;

const renderRow = (withRadio = true) =>
  renderParty(<ScanCodeRow />, withRadio ? {} : { radio: false });

describe('ScanCodeRow (Club tab)', () => {
  it('asks before joining the party from a friend’s Party QR code, then joins', async () => {
    const { radio } = await renderRow();
    const before = radio.adminLog.length;
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());

    expect(await screen.findByText(copy.confirmTitle)).toBeTruthy();
    expect(radio.adminLog).toHaveLength(before); // nothing on the radio until Join party
    await fireEvent.press(screen.getByRole('button', { name: copy.confirmJoin }));
    expect(await screen.findByText(copy.joined)).toBeTruthy();
    expect(radio.adminLog.length).toBeGreaterThan(before); // the radio got the party channel
    expect(router.push).not.toHaveBeenCalled();
  });

  it('leaves the radio as it was when the hunter cancels', async () => {
    const { radio } = await renderRow();
    const before = radio.adminLog.length;
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());
    await fireEvent.press(await screen.findByRole('button', { name: JOIN_CONFIRM_CANCEL }));

    expect(screen.queryByText(copy.confirmTitle)).toBeNull();
    expect(radio.adminLog).toHaveLength(before);
    expect(screen.queryByText(copy.joined)).toBeNull();
  });

  it('opens club join for a Club QR code, with no radio and no internet', async () => {
    await renderRow(false);
    const link = clubJoinUrl();
    await scanWith(SCAN_ROW_LABEL, link);

    // The route gets a handle, never the link (it holds the club's key).
    const [[route]] = jest.mocked(router.push).mock.calls as unknown as [[{ params: object }]];
    expect(route).toEqual({ pathname: JOIN_ROUTE, params: { code: expect.any(String) } });
    expect(JSON.stringify(route)).not.toContain(link.split('cs=')[1]!.slice(0, 12));
    expect(scannedClubLink((route.params as { code: string }).code)).toBe(link);
  });

  it('asks for a radio before joining a party', async () => {
    await renderRow(false);
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());
    expect(await screen.findByText(copy.needsRadio)).toBeTruthy();
  });

  it('explains a code that is not a code from the app', async () => {
    await renderRow();
    await scanWith(SCAN_ROW_LABEL, 'https://example.com/menu');
    expect(await screen.findByText(copy.notACode)).toBeTruthy();
  });
});

describe('ScanCodeRow (Club tab)', () => {
  it('in a party already, offers Leave and join this one, and only joins when asked', async () => {
    const services = inParty([RADIO_B]);
    const { radio } = await renderParty(<ScanCodeRow />, { services });
    const before = radio.adminLog.length;
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());

    expect(await screen.findByText(copy.alreadyInParty)).toBeTruthy();
    expect(radio.adminLog).toHaveLength(before); // nothing changed on the radio yet
    expect((await services.partyStore.load())!.id).toBe('partyAAA');

    await fireEvent.press(screen.getByRole('button', { name: copy.leaveAndJoin }));
    expect(await screen.findByText(copy.joined)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.leaveAndJoin })).toBeNull();
    expect(await services.partyStore.load()).toMatchObject({ id: 'p1', role: 'member' });
  });

  it('drops the Leave and join offer when you scan again', async () => {
    await renderParty(<ScanCodeRow />, { services: inParty() });
    await scanWith(SCAN_ROW_LABEL, partyJoinUrl());
    expect(await screen.findByRole('button', { name: copy.leaveAndJoin })).toBeTruthy();

    await scanWith(SCAN_ROW_LABEL, 'https://example.com/menu');
    expect(await screen.findByText(copy.notACode)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.leaveAndJoin })).toBeNull();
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

describe('ScanCodeRow (Club tab), in a club', () => {
  it.each(PHONE_OSES)(
    '%s: refuses a friend’s party started outside the club, in plain words, radio untouched',
    async (os) => {
      asPhone(os);
      const { radio } = await renderParty(<ScanCodeRow />, { services: inClub() });
      const before = radio.adminLog.length;
      await scanWith(SCAN_ROW_LABEL, partyJoinUrl());

      expect(await screen.findByText(copy.outsideClub)).toBeTruthy();
      expect(copy.outsideClub).not.toMatch(/frequen|channel|key|slot|preset|region/i);
      expect(screen.queryByText(copy.confirmTitle)).toBeNull();
      expect(radio.adminLog).toHaveLength(before);
      expect(router.push).not.toHaveBeenCalled();
    },
  );

  it.each(PHONE_OSES)('%s: asks before joining a party from the club', async (os) => {
    asPhone(os);
    await renderParty(<ScanCodeRow />, { services: inClub() });
    await scanWith(SCAN_ROW_LABEL, clubPartyJoinUrl());
    expect(await screen.findByText(copy.confirmTitle)).toBeTruthy();
    expect(screen.queryByText(copy.outsideClub)).toBeNull();
  });
});
