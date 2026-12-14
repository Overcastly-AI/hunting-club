// UI Director review, 2026-11-27, batch 2: the sign-in code step and backdrop, and wording. Its
// loading skeletons: review1127Loading.test.tsx.
import { opacity, uiTextScale } from '@huntclub/design';
import {
  ClubSession,
  emailCodeRules,
  memoryTokenStore,
  signInCopy,
  STAND_STATUS_LABELS,
} from '@huntclub/shared';
import { CLUB_PACK_SOURCE } from '@huntclub/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { adminApi } from '../api/admin';
import { App } from '../App';
import { CUSTOM_RANGE } from '../pages/harvestsCopy';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { openAt, renderSignedIn } from '../testing/app';
import { fakeClubClient, fakeCognitoAuth, sampleData, testCode } from '../testing/fakeClubApi';
import { packArchive, packFetch } from '../testing/packArchive';
import { groundLoaded, isClubSource } from '../testing/fakeGround';
import { packSource } from '../map/packProtocol';
import { requestCode } from '../testing/shell';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { slot } from '../map/slots';

function renderSignInPage() {
  const auth = fakeCognitoAuth();
  const session = new ClubSession(auth, memoryTokenStore());
  openAt('');
  render(<App session={session} api={adminApi(fakeClubClient(sampleData()))} />);
  return { auth };
}

describe('sign-in code step', () => {
  it('labels the field by the code length, with the numeric keypad and one-time-code fill', async () => {
    renderSignInPage();
    const input = (await requestCode()) as HTMLInputElement;
    const { length } = emailCodeRules('signIn');
    expect(signInCopy.code('signIn')).toBe(`${length}-digit code`);
    expect(screen.getByLabelText(`${length}-digit code`)).toBe(input);
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.maxLength).toBe(length);
  });

  it('sends the code once when the last digit lands, even if Sign in is pressed too', async () => {
    const { auth } = renderSignInPage();
    const confirm = vi.spyOn(auth, 'confirmCode');
    const input = await requestCode();
    const code = testCode();
    fireEvent.change(input, { target: { value: code.slice(0, -1) } });
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.signingIn }));
    fireEvent.submit(input.closest('form')!);
    await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});

describe('sign-in page (redesign spec 6.3)', () => {
  it("puts the sample property's aerial in the map beside the form, read like a club's pack and dimmed", async () => {
    const fetch = packFetch(SAMPLE_PACK, packArchive(SAMPLE_PACK));
    vi.stubGlobal('fetch', fetch);
    try {
      renderSignInPage();
      await screen.findByLabelText(signInCopy.email);
      // Only the pack on its ground, dimmed into it, the sample club over it: no tile host is
      // asked for anything.
      const { style } = await groundLoaded();
      expect(Object.keys(style.sources).filter((id) => !isClubSource(id))).toEqual([
        CLUB_PACK_SOURCE,
      ]);
      expect(style.sources[CLUB_PACK_SOURCE]).toEqual(packSource(SAMPLE_PACK));
      expect(style.layers.find((l) => l.id === CLUB_PACK_SOURCE)!.paint).toMatchObject({
        'raster-opacity': opacity.backdrop,
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(opacity.backdrop).toBe(0.45);
  });

  it('on a phone or tablet: the Card alone on the page, no map band, a 16 px email field', async () => {
    renderSignInPage();
    const email = await screen.findByLabelText(signInCopy.email);
    // The map's pane shows from the desktop width only.
    const pane = document.querySelector(slot('map'))!.parentElement!;
    expect(pane.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'lg:block']));
    // The Card on the page fill; on a desktop the same block sits plain in its column.
    const card = email.closest('[data-slot="card"]')!;
    expect(card.className.split(' ')).toEqual(
      expect.arrayContaining(['p-6', 'lg:border-0', 'lg:bg-transparent', 'lg:p-0']),
    );
    // iOS zooms into a field under 16 px: the email is the field style, 16 on touch.
    expect(email.className).toContain('text-field');
    expect(uiTextScale.field.size.touch).toBe(16);
  });

  it('draws the code as one field of tabular figures, filled from the email (one-time-code)', async () => {
    renderSignInPage();
    const code = (await requestCode()) as HTMLInputElement;
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.className).toContain('text-code');
    expect(uiTextScale.code.tabular).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: signInCopy.checkEmail })).toBeTruthy();
  });
});

describe('wording', () => {
  it('calls an open stand Available, on the stands list and the map', async () => {
    expect(STAND_STATUS_LABELS.open).toBe('Available');
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('heading', { level: 1, name: 'Stands and zones' });
    // The table's status column and the map both say it.
    const table = await screen.findByRole('table', { name: 'Stands' });
    expect(within(table).getAllByText('Available').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Big Oak Ladder, Available,/ })).toBeTruthy();
    expect(screen.queryByText('Open')).toBeNull();
  });

  it('gives the season dates the same field box as the other filters', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await screen.findByLabelText('Season'), {
      target: { value: CUSTOM_RANGE.value },
    });
    const start = await screen.findByLabelText('Season starts');
    const season = screen.getByLabelText('Season');
    // The kit's field box: the same height and edge as the Season select beside it.
    expect(start.getAttribute('data-slot')).toBe('input');
    expect(season.getAttribute('data-slot')).toBe('native-select');
    for (const c of ['h-field', 'rounded-md']) {
      expect(start.classList.contains(c)).toBe(true);
      expect(season.classList.contains(c)).toBe(true);
    }
  });
});
