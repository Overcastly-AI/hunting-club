// UI Director review, 2026-11-27, batch 2: the sign-in code step and backdrop, loading
// skeletons, empty states and wording.
import { opacity, uiTextScale } from '@huntclub/design';
import {
  ClubSession,
  emailCodeRules,
  memoryTokenStore,
  polygonBounds,
  signInCopy,
  STAND_STATUS_LABELS,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { adminApi } from '../api/admin';
import { App } from '../App';
import { Loading, type LoadingLayout } from '../components/Loading';
import { SKELETON_DELAY_MS } from '../components/ui';
import { SAMPLE_PACK } from '../map/samplePack';
import { CUSTOM_RANGE } from '../pages/Harvests';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { globalCss } from '../theme/css';
import { openAt, renderSignedIn } from '../testing/app';
import {
  fakeClubClient,
  fakeCognitoAuth,
  fakeTokens,
  sampleData,
  testCode,
} from '../testing/fakeClubApi';
import { packArchive, packFetch } from '../testing/packArchive';
import { requestCode } from '../testing/shell';
import { ADMIN_NAV_LABEL } from '../shell/Shell';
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
    const fetch = packFetch(SAMPLE_PACK, packArchive(polygonBounds(SAMPLE_PROPERTY.boundary)));
    vi.stubGlobal('fetch', fetch);
    try {
      renderSignInPage();
      await screen.findByLabelText(signInCopy.email);
      const map = document.querySelector(slot('map'))!;
      await waitFor(() =>
        expect(map.querySelectorAll(`${slot('basemap')} image`).length).toBeGreaterThan(0),
      );
      for (const [url] of fetch.mock.calls) expect(url).toBe(`/${SAMPLE_PACK.s3Key}`);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(opacity.backdrop).toBe(0.45);
    const basemap = document.querySelector(`${slot('basemap')}[data-backdrop]`)!;
    expect(basemap.getAttribute('opacity')).toBe(String(opacity.backdrop));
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
    expect(code.className).toContain('text-stat');
    expect(uiTextScale.stat.tabular).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: signInCopy.checkEmail })).toBeTruthy();
  });
});

describe('loading', () => {
  afterEach(() => vi.useRealTimers());

  it.each<[LoadingLayout, string]>([
    ['table', '.ui-table-wrap .ui-table tbody tr'],
    ['stats', '.ui-stat-grid .ui-skeleton--tile'],
    ['map', '.ui-skeleton--map'],
    ['page', '.ui-skeleton--title'],
  ])(
    'shows nothing for 200 ms, then the %s skeleton, with a polite status throughout',
    (layout, shape) => {
      vi.useFakeTimers();
      const { container } = render(<Loading layout={layout} />);
      const status = within(container).getByRole('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(container.querySelector('.ui-skeleton')).toBeNull();
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
      expect(container.querySelector('.ui-skeleton')).toBeNull();
      act(() => vi.advanceTimersByTime(1));
      expect(container.querySelector(shape)).toBeTruthy();
      // The shapes are hidden from screen readers, which hear the status once.
      for (const el of container.querySelectorAll('.ui-skeleton'))
        expect(el.closest('[aria-hidden="true"]')).toBeTruthy();
    },
  );

  it('draws skeleton table rows at the table row height, and keeps every skeleton still under reduced motion', () => {
    const css = globalCss();
    expect(css).toMatch(/\.ui-table td \{ height: \d+px;/);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{ \.ui-skeleton \{ animation: none; background-image: none; \} \}/,
    );
  });

  it('has no "Loading…" line left anywhere', async () => {
    const client = fakeClubClient(sampleData());
    const never = () => new Promise<never>(() => undefined);
    vi.spyOn(client, 'listMembers').mockImplementation(never);
    window.location.hash = '#/roster';
    const session = new ClubSession(fakeCognitoAuth(), memoryTokenStore(fakeTokens()));
    render(<App session={session} api={adminApi(client)} />);
    await screen.findByRole('heading', { level: 1, name: 'Roster' });
    await waitFor(() => expect(document.querySelector('.loading--table .ui-table')).toBeTruthy());
    expect(screen.queryByText(/Loading…/)).toBeNull();
  });
});

describe('wording', () => {
  it('calls an open stand Available, on the stands list and the map', async () => {
    expect(STAND_STATUS_LABELS.open).toBe('Available');
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('heading', { level: 1, name: 'Stands and areas' });
    // The list shows a status only when it is not the default; the map reads it out.
    await screen.findByRole('list', { name: 'Stands' });
    expect(screen.getByRole('button', { name: /^Big Oak Ladder, Available,/ })).toBeTruthy();
    expect(screen.queryByText('Open')).toBeNull();
  });

  it('gives the season dates the same field box as the other filters', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await screen.findByLabelText('Season'), {
      target: { value: CUSTOM_RANGE.value },
    });
    const start = await screen.findByLabelText('Season starts');
    expect(start.closest('.ui-field')!.classList.contains('filters__date')).toBe(true);
    expect(start.classList.contains('ui-input')).toBe(true);
    expect(globalCss()).toContain('.filters__date { flex: 0 1 15rem; min-width: 10rem; }');
  });
});
