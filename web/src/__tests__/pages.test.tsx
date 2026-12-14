import { decodeJoinUrl, JOIN_WEB_PATH } from '@huntclub/mesh';
import {
  ADMIN_PATH,
  APP_NAME,
  CHECKOUT_RETURN_PATHS,
  CLUB_MAP_LAYER_CHOICES,
  CLUB_PRICING,
  type ClubApiClient,
  BETA_SIGNUP_PATH,
  emailCodeRules,
  JOIN_BETA_LABEL,
  INITIALS_MAX,
  LEGAL_DOCS,
  LEGAL_PATHS,
  sentenceText,
  MAP_PACK_CLUB_INACTIVE,
  type Polygon,
  ClubApiRequestError,
  SUBSCRIPTION_STATUS_LABELS,
  TEXT_PROBLEMS,
  WEB_DOMAINS,
  NO_RADIO_PAIRED,
} from '@huntclub/shared';
import { buildMapStyle } from '@huntclub/shared';
import { groundLoaded, isClubLayer } from '../testing/fakeGround';
import {
  ClubSession,
  memoryTokenStore,
  RESEND_CODE_COOLDOWN_SECONDS,
  signInCopy,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { adminApi } from '../api/admin';
import { App } from '../App';
import * as download from '../download';
import * as navigate from '../navigate';
import { Loading, LOADING_LABEL } from '../components/Loading';
import { Root } from '../Root';
import { pageTitle } from '../title';
import type { WebClubServices } from '../cloud';
import {
  fakeClubClient,
  fakeCognitoAuth,
  sampleData,
  SIGNED_IN,
  testCode,
} from '../testing/fakeClubApi';
import { BUSY, findLoaded, go, openAt, renderSignedIn, settled } from '../testing/app';
import { accountButton, requestCode, signIn } from '../testing/shell';
import { statCells, statGrid } from '../testing/stats';
import { tableRows } from '../testing/tables';
import { fakeClipboard } from '../testing/clipboard';
import { createInviteLink, openInvite } from '../testing/roster';
import { SAMPLE_CAPTION } from '../pages/SignInMap';
import { SUBSCRIPTION_STRIP } from '../pages/Billing';
import { REDIRECT_ERRORS } from '../pages/billingCheckout';
import { CHECKOUT_CONFIRMING, CLUB_LIMIT_REACHED } from '@huntclub/shared';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { SEASON_AT_A_GLANCE } from '../pages/harvestsCopy';
import { DRAW_LINE_FIRST, PLAN_NEEDED } from '../pages/MapPacks';
import { START_BUILD } from '../pages/MapPackBuild';
import { buildButton, openBuildDialog, packCards, packList, startBuild } from '../testing/mapPacks';
import { NO_OTHER_MEMBERS } from '../pages/rosterCopy';
import { COPY_INVITE, CREATE_INVITE, INVITE_TITLE } from '../components/inviteCopy';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { slot } from '../map/slots';
import { DATA_TABLE_STACK_MEDIA } from '@huntclub/ui/components/data-table';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { tabStops } from '@huntclub/ui/testing/kit';
import { matchMediaOnly } from '@huntclub/ui/testing/media';
import { creditOf, shownCredit } from '../testing/credit';

/** An Empty block (a page's empty state). */
const EMPTY = '[data-slot="empty"]';

/** The Stands page's table of stands as it shows now (maybe what it last loaded). */
const standsTable = () => screen.getByRole('table', { name: 'Stands' });

/**
 * The Stands page's table of stands, once it shows loaded. A stand's name is also drawn on the
 * map beside it, so a test reads names from the table.
 */
const standsList = () => findLoaded(standsTable);

/** Every call that changes club data on the server: none may run just from opening a page. */
const WRITES = [
  'createClub',
  'createInvite',
  'requestMapPack',
  'startCheckout',
  'openBillingPortal',
  'redeemInvite',
] as const;

/** An inline field error: shown under the input, which is marked invalid and points to it. */
function expectFieldError(input: HTMLElement, message: string) {
  const error = screen.getByText(message);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')).toContain(error.id);
}

/** Signed-in services over a fake club client, so a test can make one call fail. */
function servicesFor(client: ClubApiClient): WebClubServices {
  return {
    session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
    api: adminApi(client),
  };
}

function renderApp(
  data = sampleData(),
  services: WebClubServices = {
    session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
    api: adminApi(fakeClubClient(data)),
  },
) {
  openAt('');
  return render(<App {...services} />);
}

describe('sign in', () => {
  it('signs in with an email and the emailed code', async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    await vi.waitFor(() => expect(document.title).toBe(`Sign in · ${APP_NAME}`));
    await signIn();
    // The title is set in an effect after the signed-in render commits.
    await vi.waitFor(() => expect(document.title).toBe(`My club · Club admin · ${APP_NAME}`));
    // The account button names the signed-in admin by their club name.
    const me = sampleData().members.find((m) => m.userId === SIGNED_IN.userId)!;
    const button = await accountButton();
    await vi.waitFor(() => expect(button.textContent).toContain(me.displayName));
  });

  it("puts a sample club's map beside the form, captioned as a sample", async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    const map = screen.getByRole('img', { name: new RegExp(`^${SAMPLE_CAPTION}`) });
    // Pinned by MapLibre once it is up.
    await vi.waitFor(() => expect(map.querySelectorAll(slot('stand'))).toHaveLength(3));
    expect(screen.getByText(SAMPLE_CAPTION)).toBeTruthy();
    await signIn();
    // Signed-in pages draw only the club's own map.
    expect(screen.queryByText(SAMPLE_CAPTION)).toBeNull();
  });

  it('explains a wrong code and stays on the code step', async () => {
    renderApp();
    window.location.hash = '#/roster';
    // The code goes as soon as its last digit lands.
    fireEvent.change(await requestCode(), { target: { value: '99999999' } });
    expect((await screen.findByRole('alert')).textContent).toBe(signInCopy.errors.wrong_code);
    expect(screen.getByLabelText(signInCopy.code('signIn'))).toBeTruthy();
    // The route asked for stays put on the sign-in screen, then opens once signed in.
    expect(window.location.hash).toBe('#/roster');
    fireEvent.change(screen.getByLabelText(signInCopy.code('signIn')), {
      target: { value: testCode() },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Members' })).toBeTruthy();
  });

  it.each(['signUp', 'signIn'] as const)(
    'expects the %s code length from the challenge, and never cuts a long paste',
    async (kind) => {
      const { length, validFor } = emailCodeRules(kind);
      renderApp(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(kind), memoryTokenStore()),
        api: adminApi(fakeClubClient(sampleData())),
      });
      const input = (await requestCode(kind)) as HTMLInputElement;
      // The label, the field's limit and the check all come from the one length rule.
      expect(screen.getByLabelText(`${length}-digit code`)).toBe(input);
      expect(input.maxLength).toBe(length);
      expect(screen.getByText(signInCopy.codeHelp(kind)).textContent).toContain(validFor);
      // A paste is read whole: one digit too many is refused on submit, never cut short.
      const tooLong = testCode(kind) + '9';
      fireEvent.paste(input, {
        clipboardData: { getData: () => tooLong.split('').join(' ') },
      });
      expect(input.value).toBe(tooLong);
      fireEvent.click(screen.getByRole('button', { name: signInCopy.confirm }));
      expectFieldError(input, signInCopy.codeIncomplete(kind));
      expect(signInCopy.codeIncomplete(kind)).toContain(String(length));
      fireEvent.change(input, { target: { value: testCode(kind) } });
      await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
    },
  );

  it('shows one message at a time', async () => {
    renderApp();
    const input = await requestCode();
    fireEvent.change(input, { target: { value: '99999999' } });
    await screen.findByRole('alert');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.confirm }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(signInCopy.codeIncomplete('signIn'))).toBeTruthy();
  });

  it('keeps only digits, and asks for every digit on submit next to the field', async () => {
    renderApp();
    const input = (await requestCode()) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12a4' } });
    expect(input.value).toBe('124');
    const submit = screen.getByRole<HTMLButtonElement>('button', { name: signInCopy.confirm });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expectFieldError(input, signInCopy.codeIncomplete('signIn'));
    expect(input.getAttribute('aria-describedby')).toContain(
      screen.getByText(signInCopy.codeHelp('signIn')).id,
    );
  });

  it('checks the email on submit and explains a typo inline, without asking for a code', async () => {
    const auth = fakeCognitoAuth();
    const start = vi.spyOn(auth, 'requestCode');
    renderApp(sampleData(), { session: new ClubSession(auth, memoryTokenStore()), api: undefined });
    const email = await screen.findByLabelText<HTMLInputElement>(signInCopy.email);
    expect(email.getAttribute('inputmode')).toBe('email');
    expect(email.getAttribute('autocapitalize')).toBe('none');
    expect(email.getAttribute('spellcheck')).toBe('false');
    expect(email.placeholder).toBe(signInCopy.emailPlaceholder);
    fireEvent.change(email, { target: { value: 'dale@example' } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expectFieldError(email, signInCopy.errors.invalid_email);
    expect(start).not.toHaveBeenCalled();
  });

  it('says Sending code while the code is on its way', async () => {
    renderApp();
    fireEvent.change(await screen.findByLabelText(signInCopy.email), {
      target: { value: 'dale@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expect(screen.getByRole('button', { name: signInCopy.sending })).toBeTruthy();
    await screen.findByLabelText(signInCopy.code('signIn'));
  });

  it('sends a new code on request after the cooldown, with the expiry and a spam hint', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderApp();
    await requestCode();
    expect(screen.getByText(signInCopy.codeHelp('signIn')).textContent).toMatch(/10 minutes.*spam/);
    const wait = screen.getByRole<HTMLButtonElement>('button', {
      name: signInCopy.resendIn(RESEND_CODE_COOLDOWN_SECONDS),
    });
    expect(wait.disabled).toBe(true);
    // One tick a second, as the countdown runs.
    for (let i = 0; i <= RESEND_CODE_COOLDOWN_SECONDS; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }
    vi.useRealTimers();
    fireEvent.click(screen.getByRole('button', { name: signInCopy.resend }));
    expect((await screen.findByRole('status')).textContent).toBe(signInCopy.resent);
    // A resend submits nothing: the empty code field is not checked.
    expect(
      screen.getByLabelText(signInCopy.code('signIn')).getAttribute('aria-invalid'),
    ).toBeNull();
    expect(screen.queryByText(signInCopy.codeIncomplete('signIn'))).toBeNull();
  });

  it('shows the app name, logo, who it is for, the free app and Privacy and Terms links', async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    expect(screen.getByText(APP_NAME)).toBeTruthy();
    expect(screen.getByText(signInCopy.intro)).toBeTruthy();
    // The bare mark beside the wordmark, its lines in the page's text color.
    expect(
      document.querySelector('[data-slot="brand"] [data-logo="mark"] svg')?.getAttribute('viewBox'),
    ).toBeTruthy();
    // A hunter with no club gets the free app, which needs no account.
    expect(screen.getByText(signInCopy.freeApp)).toBeTruthy();
    expect(screen.getByRole('link', { name: JOIN_BETA_LABEL }).getAttribute('href')).toBe(
      BETA_SIGNUP_PATH,
    );
    // M5/M6: the shared agreement, each document a link with a 48 px touch target (`hit`).
    const agreement = screen.getByText(
      (_, el) => el?.tagName === 'P' && el.textContent === sentenceText(signInCopy.agreement),
    );
    for (const [id, doc] of Object.entries(LEGAL_DOCS)) {
      const link = within(agreement).getByRole('link', { name: doc.title });
      expect(link.getAttribute('href')).toBe(LEGAL_PATHS[id as keyof typeof LEGAL_PATHS]);
      expect(link.className).toMatch(/\bhit\b/);
    }
  });

  it('says the club service is not ready when the cloud ids are not set yet', () => {
    renderApp(sampleData(), { session: undefined, api: undefined });
    expect(screen.getByText(/not available yet/)).toBeTruthy();
  });
});

describe('club pages', () => {
  it('shows the club, with every page in the navigation', async () => {
    renderApp();
    await signIn();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' }),
    ).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
    const labels = ['My club', 'Members', 'Stands and zones', 'Harvests', 'Map packs', 'Billing'];
    for (const label of labels) {
      expect(within(nav).getByRole('link', { name: label })).toBeTruthy();
    }
  });

  it('offers to create a club when there is none, checking the form on submit', async () => {
    renderApp({ ...sampleData(), club: null });
    await signIn();
    const name = await screen.findByLabelText('Club name');
    // Members never see channels, keys, presets or regions outside Advanced settings (CLAUDE.md).
    expect(document.body.textContent).not.toMatch(/\b(channel|key|preset|region)s?\b/i);
    const create = screen.getByRole<HTMLButtonElement>('button', { name: 'Create club' });
    expect(create.disabled).toBe(false);
    expect(
      screen.getByText(`Up to ${INITIALS_MAX} letters or numbers, shown on the map`),
    ).toBeTruthy();
    fireEvent.click(create);
    expectFieldError(name, 'Enter the club name.');
    expectFieldError(screen.getByLabelText('Your name'), 'Enter your name.');
    // Focus goes to the first field to fix (UI review 2026-12-09).
    await waitFor(() => expect(document.activeElement).toBe(name));
    // A control character (a terminal escape) is refused in the shared rule's words.
    fireEvent.change(name, { target: { value: 'Pine\u001b[31mHollow' } });
    fireEvent.click(create);
    expectFieldError(name, TEXT_PROBLEMS.singleLine);
    fireEvent.change(name, { target: { value: 'Pine Hollow' } });
    fireEvent.click(create);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Your name')));

    fireEvent.change(name, { target: { value: 'Pine Hollow' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Pat Lane' } });
    fireEvent.change(screen.getByLabelText('Your initials'), { target: { value: 'pl' } });
    fireEvent.click(create);
    expect(await screen.findByRole('heading', { level: 1, name: 'Pine Hollow' })).toBeTruthy();
    const created = screen.getByText('Club created').closest('[role="status"]') as HTMLElement;
    await waitFor(() =>
      expect(created.textContent).toContain(
        `Start your ${CLUB_PRICING.trialDays}-day free trial on Billing.`,
      ),
    );
    expect(within(created).getByRole('link', { name: 'Billing' }).getAttribute('href')).toBe(
      '#/billing',
    );
  });

  it('Club created promises no free trial to an account that used its own', async () => {
    renderApp({ ...sampleData(), club: null, trialAvailable: false });
    await signIn();
    fireEvent.change(await screen.findByLabelText('Club name'), {
      target: { value: 'Second Camp' },
    });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Pat Lane' } });
    fireEvent.change(screen.getByLabelText('Your initials'), { target: { value: 'PL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create club' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Second Camp' })).toBeTruthy();
    const created = screen.getByText('Club created').closest('[role="status"]') as HTMLElement;
    await waitFor(() =>
      expect(created.textContent).toContain(`${CLUB_PRICING.noTrial.cta} on Billing.`),
    );
    expect(created.textContent).not.toMatch(/free trial/i);
    expect(within(created).getByRole('link', { name: 'Billing' }).getAttribute('href')).toBe(
      '#/billing',
    );
  });

  it('sums up the club: members and subscription (the counts are in Stands and zones), each linking to its page', async () => {
    const data = sampleData();
    renderApp({ ...data, club: { ...data.club!, acreage: undefined } });
    await signIn();
    const summary = await screen.findByRole('list', { name: 'Club summary' });
    const links = within(summary)
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      [`Members ${data.members.length}`, '#/roster'],
      ['Subscription Active', '#/billing'],
    ]);
    // Each summary row is one link: nothing else in it takes a tab stop.
    expect(tabStops(summary)).toEqual(within(summary).getAllByRole('link'));
    expect(screen.queryByText(/Acreage/)).toBeNull();
  });

  it('shows the plans before there is a club, with the way to start the trial', async () => {
    renderApp({ ...sampleData(), club: null });
    await signIn();
    go('#/billing');
    const plans = await screen.findByRole('list', { name: 'Prices' });
    for (const { label, price } of Object.values(CLUB_PRICING.intervals)) {
      expect(plans.textContent).toContain(label);
      expect(plans.textContent).toContain(price);
    }
    expect(screen.getByText(CLUB_PRICING.terms)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create your club' }).getAttribute('href')).toBe(
      '#/club',
    );
    expect(screen.getByText(/then start the free trial here/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull();
  });

  it('shows Page not found for an unknown page, with the way back to the app', async () => {
    renderApp();
    await signIn();
    go('#/nope');
    const heading = await screen.findByRole('heading', { name: 'Page not found' });
    // A crossed-out map pin, then links to My club and Members.
    expect(heading.closest('section')!.querySelector('[data-slot="empty-media"] svg')).toBeTruthy();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'My club' }).getAttribute('href')).toBe(
      `${ADMIN_PATH}#/club`,
    );
    expect(within(main).getByRole('link', { name: 'Members' }).getAttribute('href')).toBe(
      `${ADMIN_PATH}#/roster`,
    );
    await vi.waitFor(() =>
      expect(document.title).toBe(`Page not found · Club admin · ${APP_NAME}`),
    );
  });

  it('lists the roster and makes an invite QR carrying a club join link', async () => {
    renderApp();
    await signIn();
    go('#/roster');
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(screen.getByText('Guest until December 31, 2026')).toBeTruthy();
    expect(screen.getByText('!db01a2c4')).toBeTruthy();
    expect(screen.getAllByText(NO_RADIO_PAIRED).length).toBeGreaterThan(0);

    const dialog = await createInviteLink();
    expect(await within(dialog).findByRole('img', { name: 'Club invite QR code' })).toBeTruthy();
    const link = screen.getByTestId<HTMLInputElement>('invite-link').value;
    expect(within(dialog).getByText(/^Works until /)).toBeTruthy();
    expect(link.startsWith(`https://${WEB_DOMAINS.dev}${JOIN_WEB_PATH}#`)).toBe(true);
    expect(decodeJoinUrl(link).target).toMatchObject({
      kind: 'club',
      clubId: sampleData().club!.id,
      // The invite page names the club ("Join <club name>").
      clubName: sampleData().club!.name,
    });
  });

  it("draws each roster avatar with the member's saved initials, else ones from the name", async () => {
    const data = sampleData();
    const ruth = data.members.find((m) => m.displayName === 'Ruth Keller')!;
    ruth.initials = 'RUK';
    await renderSignedIn(data, '#/roster');
    const avatar = (name: string) =>
      screen.getByText(name).closest('tr')?.querySelector('[data-slot="avatar"]')?.textContent;
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(avatar('Ruth Keller')).toBe('RUK');
  });

  it('makes no invite until the admin asks: opening the roster or going to its invite writes nothing', async () => {
    const client = fakeClubClient(sampleData());
    const writes = WRITES.filter((name) => name in client).map((name) =>
      vi.spyOn(client, name as keyof ClubApiClient),
    );
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/roster');
    // "Invite members" opens the invite Dialog, focus inside it, and makes nothing.
    const section = await openInvite();
    expect(section.contains(document.activeElement)).toBe(true);
    await act(async () => new Promise((done) => setTimeout(done, 50)));
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(within(section).queryByRole('img', { name: 'Club invite QR code' })).toBeNull();
    expect(screen.queryByTestId('invite-link')).toBeNull();
    // Asking makes exactly one, and the Dialog shows its QR code and the copy action.
    fireEvent.click(within(section).getByRole('button', { name: CREATE_INVITE }));
    await screen.findByTestId('invite-link');
    expect(within(section).getByRole('img', { name: 'Club invite QR code' })).toBeTruthy();
    expect(within(section).getByRole('button', { name: COPY_INVITE })).toBeTruthy();
    expect(client.createInvite).toHaveBeenCalledTimes(1);
  });

  it('passes axe with the invite Dialog open, its link and QR code showing', async () => {
    renderApp();
    await signIn();
    go('#/roster');
    const dialog = await createInviteLink();
    await screen.findByTestId('invite-link');
    expect(await axeViolations(dialog)).toEqual([]);
  });

  it('lists stands with plain-language types, and zones', async () => {
    renderApp();
    await signIn();
    go('#/stands');
    const stands = within(await standsList());
    expect(stands.getByText('Big Oak Ladder')).toBeTruthy();
    expect(stands.getByText(/Tree stand/)).toBeTruthy();
    expect(screen.getAllByText('North 40').length).toBeGreaterThan(0);
    // The header counts them, and says every member's map has them (redesign spec 6.6).
    const heading = screen.getByRole('heading', { level: 1, name: 'Stands and zones' });
    const description = heading.closest('[data-slot="page-header"]')!.textContent;
    expect(description).toMatch(
      /3 stands and 2 zones( on [\d,]+ acres)?\. Every member's map has them\./,
    );
  });

  it('draws the stands and zones on the same basemap as My club: Hunt Hybrid', async () => {
    renderApp();
    await signIn();
    go('#/stands');
    const map = await screen.findByRole('application', { name: /^Map of the club/ });
    // The club map's defaults: Hunt Hybrid, the aerial with its overlays and places and
    // boundaries, the club drawn over it.
    const { style } = await groundLoaded();
    const hybrid = buildMapStyle(CLUB_MAP_LAYER_CHOICES, { theme: 'dark' });
    expect(style.layers.slice(0, hybrid.layers.length)).toEqual(hybrid.layers);
    expect(style.layers.slice(hybrid.layers.length).every(isClubLayer)).toBe(true);
    expect(style.layers.some((l) => l.id === 'labels-place')).toBe(true);
    expect(shownCredit(map.closest(slot('map'))!)).toEqual(
      creditOf(CLUB_MAP_LAYER_CHOICES, null, 'full'),
    );
  });

  describe('harvests', () => {
    async function openHarvests(data = sampleData(), services?: WebClubServices) {
      renderApp(data, services);
      await signIn();
      go('#/harvests');
      // The 2026–27 season: 1 September 2026 to 31 January 2027.
      fireEvent.change(await screen.findByLabelText('Season'), { target: { value: '2026' } });
      // Its harvests are in (Export CSV is unavailable until they are).
      await settled();
    }
    /** Waits for the season's Total Card to read `count` (a bare number shows elsewhere too). */
    const expectHarvestCount = (count: number) =>
      vi.waitFor(async () =>
        expect((await statCells(SEASON_AT_A_GLANCE))[0]).toMatch(new RegExp(`^Total${count}\\D`)),
      );

    it('summarizes the shared harvests of the season the admin picks', async () => {
      await openHarvests();
      // 7 sample harvests: one private and one from March are left out.
      await expectHarvestCount(5);
      // The summary Cards: the total by sex and members, by species, by stand.
      const [total, species, stands] = await statCells(SEASON_AT_A_GLANCE);
      expect(total).toBe('Total5Male 3 · Female 2 · 4 members');
      expect(species).toBe('By species2Deer 4 · Turkey 1');
      expect(stands).toMatch(/^By stand\d/);
      // Every harvest of the season, newest first, with who took it and where.
      const harvests = tableRows(screen.getByRole('table', { name: 'Harvests in the season' }));
      expect(harvests).toHaveLength(5);
      expect(harvests.map((r) => r[0])).toContain('November 15, 2026');
      expect(new Set(harvests.map((r) => r[2]))).toEqual(
        new Set(['Ruth Keller', 'Dale Morgan', 'Former member', 'Sam Ortiz']),
      );
      expect(harvests).toContainEqual(
        expect.arrayContaining(['November 15, 2026', 'Deer', 'Dale Morgan', 'Big Oak Ladder']),
      );
    });

    it('exports the season as CSV, safe for spreadsheets', async () => {
      const save = vi.spyOn(download, 'saveFile').mockImplementation(() => undefined);
      await openHarvests();
      fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
      const [name, text, type] = save.mock.calls[0]!;
      expect(name).toBe('harvests-2026-09-01-to-2027-01-31.csv');
      expect(type).toMatch(/^text\/csv/);
      const lines = text.split('\r\n');
      expect(lines[0]).toBe('Date,Species,Sex,Member,Stand,Zone,Notes');
      expect(lines).toContain(
        `2026-11-15,Deer,Male,Dale Morgan,Big Oak Ladder,North 40,"'=8 point, ""big"" one"`,
      );
      expect(lines).toHaveLength(7); // header, 5 harvests, trailing newline
      save.mockRestore();
    });

    // UI Director H03: a harvest a member shares with the club from the app is uploaded through
    // the shared client (createHarvest, under its id on the phone) and shows here and in the CSV.
    it("lists a member's harvest uploaded from the app, once however often it was sent", async () => {
      const data = sampleData();
      const app = fakeClubClient(data);
      const upload = {
        id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
        species: 'Elk',
        sex: 'female' as const,
        harvestedAt: '2026-12-05T14:00:00.000Z',
      };
      await app.createHarvest(data.club!.id, upload);
      // A lost answer: the app sends it again.
      await app.createHarvest(data.club!.id, upload);
      await openHarvests(data);
      await expectHarvestCount(6);
      const harvests = tableRows(screen.getByRole('table', { name: 'Harvests in the season' }));
      expect(harvests.filter((r) => r.includes('Elk'))).toEqual([
        expect.arrayContaining(['December 5, 2026', 'Elk']),
      ]);
    });

    it('keeps showing the last loaded harvests when the connection drops', async () => {
      const client = fakeClubClient(sampleData());
      await openHarvests(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
        api: adminApi(client),
      });
      await expectHarvestCount(5);
      vi.spyOn(client, 'listHarvests').mockRejectedValue(new ClubApiRequestError('network', 0));
      // Another season loads at once; offline, the last loaded harvests stay.
      fireEvent.change(screen.getByLabelText('Season'), { target: { value: '2025' } });
      expect((await screen.findByRole('status')).textContent).toMatch(/No connection/);
    });
  });

  describe('map packs', () => {
    async function openMaps(data = sampleData(), services?: WebClubServices) {
      renderApp(data, services);
      await signIn();
      go('#/maps');
    }
    it('lists packs with their status, size and reason', async () => {
      await openMaps();
      expect(await packCards()).toEqual([
        ['Aerial', 'Failed', 'Failed November 12, 2026', 'USGS did not answer'],
        ['Topo', 'Ready', 'Built November 20, 2026 · 12 MB'],
      ]);
    });

    it('passes axe with the build Dialog open', async () => {
      await openMaps();
      const dialog = await openBuildDialog();
      expect(within(dialog).getByRole('list', { name: 'Estimate' })).toBeTruthy();
      expect(await axeViolations(dialog)).toEqual([]);
    });

    it('shows the estimate, starts a build, and then shows it building', async () => {
      // Slow, so the list read after the build is the reloaded one, not the list before it.
      await openMaps(sampleData(), servicesFor(fakeClubClient(sampleData(), { slow: true })));
      const dialog = await openBuildDialog();
      fireEvent.click(within(dialog).getByRole('radio', { name: 'Aerial' }));
      expect(within(dialog).getByRole('list', { name: 'Estimate' }).textContent).toMatch(
        /Map tilesAbout [\d,]+DownloadAbout [\d.]+ [KM]B/,
      );
      fireEvent.click(within(dialog).getByRole('button', { name: START_BUILD }));
      await screen.findByText(/A map pack is being built/);
      expect((await packCards())[0]).toEqual([
        'Aerial',
        'Being built',
        'Started November 13, 2026',
      ]);
      expect(buildButton().disabled).toBe(true); // one build at a time
    });

    it('explains a build refused because another one is running', async () => {
      const client = fakeClubClient(sampleData());
      vi.spyOn(client, 'requestMapPack').mockRejectedValue(
        new ClubApiRequestError('conflict', 409),
      );
      await openMaps(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
        api: adminApi(client),
      });
      await startBuild();
      expect((await screen.findByRole('alert')).textContent).toMatch(
        /already being built.*up to 15 minutes/,
      );
    });

    it("never shows the club service's own words for a refused build", async () => {
      const client = fakeClubClient(sampleData());
      vi.spyOn(client, 'requestMapPack').mockRejectedValue(
        new ClubApiRequestError('invalid', 400, 'raw server words'),
      );
      await openMaps(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
        api: adminApi(client),
      });
      await startBuild();
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).not.toContain('raw server words');
      expect(alert.textContent).toMatch(/^\S.*\. \S.*\.$/); // what happened, then what to do
    });

    it('refuses a property too big for one pack before asking the club service', async () => {
      const data = sampleData();
      const huge: Polygon = {
        type: 'Polygon',
        coordinates: [
          [
            [-91, 40],
            [-91, 41],
            [-90, 41],
            [-91, 40],
          ],
        ],
      };
      await openMaps({
        ...data,
        properties: data.properties.map((p) => ({ ...p, boundary: huge })),
      });
      expect((await screen.findByRole('alert')).textContent).toMatch(/Too big for one map pack/);
      expect(buildButton().disabled).toBe(true);
    });

    it('shows the paid state up front, with the way to Billing, for a club with no plan', async () => {
      await openMaps({ ...sampleData(), subscription: null });
      const plate = (await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!;
      expect(plate.textContent).toMatch(/Start the 14-day free trial in Billing/);
      expect(
        within(plate as HTMLElement)
          .getByRole('link', { name: 'Go to Billing' })
          .getAttribute('href'),
      ).toBe('#/billing');
      expect(screen.queryByRole('button', { name: 'Build map pack' })).toBeNull();
      expect(screen.queryByText(/Build map pack above/)).toBeNull();
    });

    it('asks a lapsed club to renew, and keeps the packs it built', async () => {
      const data = sampleData();
      await openMaps({ ...data, subscription: { ...data.subscription!, status: 'canceled' } });
      expect((await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!.textContent).toMatch(
        /Renew the club plan in Billing/,
      );
      expect((await packCards()).length).toBe(2);
    });

    it('turns a 403 club_inactive from the build into the same paid state, keeping the club', async () => {
      const client = fakeClubClient(sampleData());
      const listMyClubs = vi.spyOn(client, 'listMyClubs');
      vi.spyOn(client, 'requestMapPack').mockRejectedValue(
        new ClubApiRequestError('club_inactive', 403, MAP_PACK_CLUB_INACTIVE),
      );
      await openMaps(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(), memoryTokenStore()),
        api: adminApi(client),
      });
      await startBuild();
      const plate = (await screen.findByText(PLAN_NEEDED.title)).closest(EMPTY)!;
      expect(plate.textContent).toMatch(/Renew the club plan in Billing/);
      expect(screen.queryByText(/Could not start the map pack/)).toBeNull();
      expect(screen.queryByText(/access to this club/)).toBeNull();
      // Not an access refusal: the club stays chosen (no fresh lookup of the account's clubs).
      const lookups = listMyClubs.mock.calls.length;
      go('#/maps');
      await packList();
      expect(listMyClubs.mock.calls.length).toBe(lookups);
    });

    it('asks for a property first', async () => {
      const data = sampleData();
      await openMaps({ ...data, properties: [] });
      const ask = (await screen.findByText('Add a property first')).closest(EMPTY)!;
      // It points to the draw tool on My club's map.
      expect(within(ask as HTMLElement).getByText(DRAW_LINE_FIRST)).toBeTruthy();
      expect(
        within(ask as HTMLElement)
          .getByRole('link', { name: 'Go to My club' })
          .getAttribute('href'),
      ).toBe('#/club');
      expect(screen.queryByRole('button', { name: 'Build map pack' })).toBeNull();
    });

    it('tells an empty list to add a property when there is no build control', async () => {
      const data = sampleData();
      await openMaps({ ...data, properties: [], mapPacks: [] });
      expect(await screen.findByText(/Add a property on the My club map first/)).toBeTruthy();
      expect(screen.queryByText(/Build map pack above/)).toBeNull();
    });

    it('tells an empty list to build one above when the build control is there', async () => {
      await openMaps({ ...sampleData(), mapPacks: [] });
      expect(await screen.findByText(/Use Build map pack above/)).toBeTruthy();
      expect(screen.queryByText(/Add a property on the My club map first/)).toBeNull();
    });
  });

  it('shows the plan, price and renewal date, the grace period, and no payment button', async () => {
    const data = sampleData();
    renderApp({ ...data, subscription: { ...data.subscription!, interval: 'year' } });
    await signIn();
    go('#/billing');
    // The shell's club block shows the same status pill: read the Billing strip's own.
    const strip = within(await statGrid(SUBSCRIPTION_STRIP));
    expect(strip.getByText(SUBSCRIPTION_STATUS_LABELS.active)).toBeTruthy();
    const yearly = CLUB_PRICING.intervals.year;
    expect(strip.getByText('Club')).toBeTruthy();
    expect(document.querySelector('[data-slot="plan-price"]')?.textContent).toBe(
      `${yearly.amount} / year`,
    );
    expect(strip.getByText('Renews on')).toBeTruthy();
    expect(strip.getByText('August 1, 2027')).toBeTruthy();
    // The grace period is said only once a payment is past due.
    expect(screen.queryByText(/grace period/i)).toBeNull();
    expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull();
  });

  it.each([
    ['a free trial', { status: 'trialing' as const }, 'Free trial ends'],
    ['a plan set to end', { cancelAtPeriodEnd: true }, 'Ends on'],
  ])('dates %s', async (_name, change, label) => {
    const data = sampleData();
    renderApp({ ...data, subscription: { ...data.subscription!, ...change } });
    await signIn();
    go('#/billing');
    const strip = within(await statGrid(SUBSCRIPTION_STRIP));
    expect(strip.getByText(label)).toBeTruthy();
    expect(screen.queryByText('Renews on')).toBeNull();
  });

  it("opens Stripe's portal from Manage subscription, or says payments aren't set up", async () => {
    const navigateTo = vi.spyOn(navigate, 'navigateTo').mockImplementation(() => undefined);
    const { unmount } = renderApp();
    await signIn();
    go('#/billing');
    fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
    await vi.waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith('https://billing.stripe.com/p/session/cus_sample'),
    );
    unmount();
    renderApp({ ...sampleData(), paymentsConfigured: false });
    await signIn();
    go('#/billing');
    fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Payments aren't set up yet/);
  });

  it('offers the free trial, yearly by default or monthly, and sends the choice to Checkout', async () => {
    const goTo = vi.spyOn(navigate, 'navigateTo').mockImplementation(() => undefined);
    const open = async () => {
      const view = renderApp({ ...sampleData(), subscription: null });
      await signIn();
      go('#/billing');
      expect(await screen.findByText('No subscription yet.')).toBeTruthy();
      return view;
    };
    const first = await open();
    const yearly = screen.getByRole('radio', { name: /Yearly: \$100\/year · 2 months free/ });
    expect(yearly.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Monthly: \$10\/month/ })).toBeTruthy();
    expect(
      screen.getByText(
        "Then $100/year or $10/month. Cancel anytime before day 14 and you won't be charged.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start your 14-day free trial' }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(goTo.mock.calls[0]![0]).toMatch(/cs_test_club_standard_year_/);
    first.unmount();

    await open();
    fireEvent.click(screen.getByRole('radio', { name: /Monthly/ }));
    fireEvent.click(screen.getByRole('button', { name: CLUB_PRICING.cta }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledTimes(2));
    expect(goTo.mock.calls[1]![0]).toMatch(/cs_test_club_standard_month_/);
    goTo.mockRestore();
  });

  it('says the club already has a subscription when Checkout is refused, with Manage subscription', async () => {
    const client = fakeClubClient({ ...sampleData(), subscription: null });
    // Subscribed since the page loaded (another tab): the club API refuses a second one.
    vi.spyOn(client, 'startCheckout').mockRejectedValue(new ClubApiRequestError('conflict', 409));
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/billing');
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect((await screen.findByRole('alert')).textContent).toBe(REDIRECT_ERRORS.subscribed);
    expect(screen.queryByText(REDIRECT_ERRORS.failed)).toBeNull();
    expect(screen.getByRole('button', { name: 'Manage subscription' })).toBeTruthy();
  });

  it('says a payment is under way when Checkout is refused for one still open, with Pay off until Stripe confirms', async () => {
    const data: MemoryClubData = { ...sampleData(), subscription: null };
    const client = fakeClubClient(data);
    // Started a moment ago (another tab, a back button): the club API refuses a second one.
    vi.spyOn(client, 'startCheckout').mockRejectedValue(
      new ClubApiRequestError('checkout_open', 409),
    );
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/billing');
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect(await screen.findByText(CHECKOUT_CONFIRMING.title)).toBeTruthy();
    expect(screen.getByText(REDIRECT_ERRORS.open)).toBeTruthy();
    expect(screen.queryByText(REDIRECT_ERRORS.failed)).toBeNull();
    const pay = screen.getByRole<HTMLButtonElement>('button', { name: CLUB_PRICING.cta });
    expect(pay.disabled).toBe(true);
    // Stripe confirms: the next check (the tab back in focus) shows the plan, and no Pay.
    data.subscription = sampleData().subscription;
    fireEvent.focus(window);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: CLUB_PRICING.cta })).toBeNull(),
    );
    expect(screen.queryByText(CHECKOUT_CONFIRMING.title)).toBeNull();
  });

  it("says payments aren't set up while Stripe prices are unset", async () => {
    renderApp({ ...sampleData(), subscription: null, paymentsConfigured: false });
    await signIn();
    go('#/billing');
    fireEvent.click(await screen.findByRole('button', { name: CLUB_PRICING.cta }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Payments aren't set up yet/);
  });
});

describe('pages on their own paths (no sign-in)', () => {
  const services = Promise.resolve({ session: undefined, api: undefined });
  const at = (pathname: string, hash = '') => ({
    pathname,
    href: `https://${WEB_DOMAINS.dev}${pathname}${hash}`,
  });

  it('thanks the admin after Checkout, and reassures after a cancel', async () => {
    const { unmount } = render(
      <Root services={services} location={at(CHECKOUT_RETURN_PATHS.success)} />,
    );
    expect(await screen.findByRole('heading', { name: 'Payment received' })).toBeTruthy();
    expect(screen.getByText(new RegExp(CHECKOUT_CONFIRMING.line))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to club admin' }).getAttribute('href')).toBe(
      `${ADMIN_PATH}#/billing`,
    );
    unmount();
    render(<Root services={services} location={at(CHECKOUT_RETURN_PATHS.cancel)} />);
    expect(await screen.findByText(/Nothing was charged/)).toBeTruthy();
    // The same words as Billing while Stripe confirms: when another Checkout may start.
    expect(screen.getByText(new RegExp(CHECKOUT_CONFIRMING.restart))).toBeTruthy();
  });

  it('shows the club admin at /app/, /app and /app/index.html', async () => {
    for (const path of [ADMIN_PATH, '/app', '/app/index.html']) {
      const { unmount } = render(<Root services={services} location={at(path)} />);
      expect(await screen.findByText(/not available yet/)).toBeTruthy();
      unmount();
    }
  });

  it('shows Page not found on any other path, with a way back to sign in', async () => {
    render(<Root services={services} location={at('/nope/deeper')} />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe(
      ADMIN_PATH,
    );
    expect(document.title).toBe(pageTitle('Page not found'));
  });
});

describe('errors, empty states and navigation', () => {
  const offline = () => new ClubApiRequestError('network', 0);

  it('explains a club that could not be created, and keeps the form', async () => {
    const client = fakeClubClient({ ...sampleData(), club: null });
    vi.spyOn(client, 'createClub').mockRejectedValue(offline());
    renderApp(undefined, servicesFor(client));
    await signIn();
    fireEvent.change(await screen.findByLabelText('Club name'), { target: { value: 'Pine' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Pat Lane' } });
    fireEvent.change(screen.getByLabelText('Your initials'), { target: { value: 'PL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create club' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No connection/);
    expect(screen.getByLabelText<HTMLInputElement>('Club name').value).toBe('Pine');
    // A change to the form takes the stale banner away (UI review 2026-12-09); so does a resend.
    fireEvent.change(screen.getByLabelText('Club name'), { target: { value: 'Pine Hollow' } });
    expect(screen.queryByText(/No connection/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create club' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No connection/);
    let resend!: (e: unknown) => void;
    vi.spyOn(client, 'createClub').mockReturnValue(new Promise((_, reject) => (resend = reject)));
    fireEvent.click(screen.getByRole('button', { name: 'Create club' }));
    await waitFor(() => expect(screen.queryByText(/No connection/)).toBeNull());
    resend(offline());
    expect((await screen.findByRole('alert')).textContent).toMatch(/No connection/);
  });

  it('says when the account has created as many clubs as it may (club_limit)', async () => {
    const client = fakeClubClient({ ...sampleData(), club: null });
    vi.spyOn(client, 'createClub').mockRejectedValue(new ClubApiRequestError('club_limit', 409));
    renderApp(undefined, servicesFor(client));
    await signIn();
    fireEvent.change(await screen.findByLabelText('Club name'), { target: { value: 'Pine' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Pat Lane' } });
    fireEvent.change(screen.getByLabelText('Your initials'), { target: { value: 'PL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create club' }));
    expect((await screen.findByRole('alert')).textContent).toBe(CLUB_LIMIT_REACHED);
  });

  it('says Making invite while it works, and explains an invite that failed', async () => {
    const client = fakeClubClient(sampleData());
    let fail!: (e: unknown) => void;
    vi.spyOn(client, 'createInvite').mockReturnValue(new Promise((_, reject) => (fail = reject)));
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/roster');
    const dialog = await createInviteLink();
    expect(within(dialog).getByRole('status').textContent).toBe('Making invite…');
    fail(new ClubApiRequestError('forbidden', 403));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Could not make the invite. Try again.',
    );
    expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('makes no invite when the radio key cannot be read (no orphan invites)', async () => {
    const client = fakeClubClient(sampleData());
    vi.spyOn(client, 'getClubSecret').mockRejectedValue(new ClubApiRequestError('not_found', 404));
    const createInvite = vi.spyOn(client, 'createInvite');
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/roster');
    await createInviteLink();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not make the invite. Try again.',
    );
    expect(createInvite).not.toHaveBeenCalled();
  });

  it('opens a page on what it last loaded at once, and refreshes it behind (stale-while-revalidate)', async () => {
    // Slow, so the fresh list is read only once it has landed, never the cached one before it.
    const client = fakeClubClient(sampleData(), { slow: true });
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/stands');
    expect(within(await standsList()).getByText('Big Oak Ladder')).toBeTruthy();
    go('#/roster');
    await screen.findByRole('heading', { level: 1, name: 'Members' });
    // Back on Stands with the club service slow: the last list shows at once, no placeholder.
    let answer!: (stands: Awaited<ReturnType<typeof client.listStands>>) => void;
    const [first, ...rest] = await client.listStands(sampleData().club!.id);
    const loads = vi
      .spyOn(client, 'listStands')
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    go('#/stands');
    const shown = await waitFor(standsTable);
    expect(within(shown).getByText('Big Oak Ladder')).toBeTruthy();
    expect(screen.queryByText(LOADING_LABEL)).toBeNull();
    // Said honestly: the list is still loading behind (aria-busy) until the fresh one lands.
    expect(shown.closest(BUSY)).toBeTruthy();
    expect(loads).toHaveBeenCalledTimes(1);
    // The fresh list replaces it when it lands.
    await act(async () => answer([{ ...first!, name: 'Big Oak Double' }, ...rest]));
    expect(within(await standsList()).getByText('Big Oak Double')).toBeTruthy();
  });

  it('puts a page’s empty state under its header, in the page column, with what to do next', async () => {
    renderApp({ ...sampleData(), mapPacks: [] });
    await signIn();
    go('#/maps');
    const empty = (await screen.findByText('No map packs yet')).closest(EMPTY) as HTMLElement;
    expect(empty.dataset.placement).toBe('page');
    // Not centred in a void: left aligned like the header, at the top, as wide as its line.
    expect(empty.className).not.toMatch(/\bjustify-center\b|\btext-center\b|\bflex-1\b/);
    expect(empty.className).toMatch(/\bitems-start\b/);
    expect(empty.className).toMatch(/\bmax-w-measure\b/);
    // In the page, after its header, inside the capped content column.
    const page = screen.getByRole('region', { name: 'Map packs' });
    expect(page.contains(empty)).toBe(true);
    const header = page.querySelector('[data-slot="page-header"]')!;
    expect(header.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(empty.closest('.max-w-page')).toBeTruthy();
    expect(within(empty).getAllByRole('listitem').length).toBeGreaterThan(0);
  });

  describe('copying the invite link', () => {
    async function invite() {
      renderApp();
      await signIn();
      go('#/roster');
      await createInviteLink();
      return (await screen.findByTestId<HTMLInputElement>('invite-link')).value;
    }

    it('says Copied only once the clipboard has it', async () => {
      const writeText = vi.fn(async () => undefined);
      fakeClipboard(writeText);
      const link = await invite();
      fireEvent.click(screen.getByRole('button', { name: COPY_INVITE }));
      expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
      expect(writeText).toHaveBeenCalledWith(link);
    });

    it('keeps the link in a read-only field to copy by hand when the browser will not copy', async () => {
      fakeClipboard(vi.fn(async () => Promise.reject(new Error('denied'))));
      const link = await invite();
      fireEvent.click(screen.getByRole('button', { name: COPY_INVITE }));
      expect(await screen.findByRole('button', { name: 'Could not copy' })).toBeTruthy();
      const field = screen.getByLabelText<HTMLInputElement>('Or send this link');
      expect(field.readOnly).toBe(true);
      expect(field.value).toBe(link);
      fireEvent.focus(field);
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, link.length]);
      expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
      fakeClipboard(undefined);
    });
  });

  it('offers Try again when a page cannot load, and loads on the retry', async () => {
    const client = fakeClubClient(sampleData());
    renderApp(undefined, servicesFor(client));
    await signIn();
    // My club's summary loads the stands too: fail only the Stands page's first load.
    await screen.findByRole('list', { name: 'Club summary' });
    const list = vi.spyOn(client, 'listStands').mockRejectedValueOnce(offline());
    go('#/stands');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(within(await standsList()).getByText('Big Oak Ladder')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('keeps the last roster, stands and map packs on screen when the connection drops', async () => {
    const client = fakeClubClient(sampleData());
    renderApp(undefined, servicesFor(client));
    await signIn();
    go('#/maps');
    expect(await packList()).toBeTruthy();
    vi.spyOn(client, 'listMapPacks').mockRejectedValue(offline());
    // The list checks again when the tab comes back.
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect((await screen.findByRole('status')).textContent).toMatch(/No connection/);
    expect(await packList()).toBeTruthy();
  });

  it('says so when nobody but the admin has joined, and there are no stands or zones', async () => {
    const data = sampleData();
    const admin = data.members.filter((m) => m.role === 'admin');
    renderApp({ ...data, members: admin, stands: [], zones: [] });
    await signIn();
    go('#/roster');
    expect(
      await screen.findByRole('heading', { level: 2, name: NO_OTHER_MEMBERS.title }),
    ).toBeTruthy();
    expect(screen.getByText(NO_OTHER_MEMBERS.line)).toBeTruthy();
    // One invite action: the empty state points to the header's "Invite members" in words, with
    // no button of its own, and nothing is made until the Dialog is asked.
    const invites = screen
      .getAllByRole('button')
      .filter((b) => /invite/i.test(b.textContent ?? ''));
    expect(invites).toEqual([screen.getByRole('button', { name: INVITE_TITLE })]);
    expect(screen.queryByRole('button', { name: CREATE_INVITE })).toBeNull();
    go('#/stands');
    expect(await screen.findByRole('heading', { level: 2, name: 'Stands 0' })).toBeTruthy();
    expect(screen.getByText('No stands yet')).toBeTruthy();
    expect(screen.getByText('No zones yet')).toBeTruthy();
  });

  it('counts members other than the signed-in admin', async () => {
    const data = sampleData();
    // Only the signed-in admin and one other member: no "no other members" line.
    renderApp({ ...data, members: data.members.slice(0, 2) });
    await signIn();
    go('#/roster');
    expect(await screen.findByText('Ruth Keller')).toBeTruthy();
    expect(screen.queryByText(/No other members yet/)).toBeNull();
    // "Invite members" is the page's one primary action (redesign spec 6.6).
    const primary = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('data-variant') === 'default');
    expect(primary).toEqual([screen.getByRole('button', { name: INVITE_TITLE })]);
  });

  it('heads the stands and zones lists with their counts', async () => {
    renderApp();
    await signIn();
    go('#/stands');
    await screen.findByRole('heading', { level: 2, name: 'Stands 3' });
    expect(screen.getByRole('heading', { level: 2, name: 'Zones 2' })).toBeTruthy();
  });

  it('asks for a club before map packs', async () => {
    renderApp({ ...sampleData(), club: null });
    await signIn();
    go('#/maps');
    expect(await screen.findByText(/Create your club first/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to My club' }).getAttribute('href')).toBe('#/club');
  });

  it('puts each table in a labelled scroll region, and stacks its rows on a phone', async () => {
    renderApp();
    await signIn();
    for (const [hash, name] of [
      ['#/roster', 'Club members'],
      ['#/stands', 'Stands'],
    ] as const) {
      go(hash);
      const region = await screen.findByRole('region', { name });
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(within(region).getByRole('table', { name })).toBeTruthy();
    }
  });

  it('stacks the roster on a phone: 48 or taller rows, the name over a muted line', async () => {
    matchMediaOnly(DATA_TABLE_STACK_MEDIA);
    try {
      await renderSignedIn(sampleData(), '#/roster');
      const list = await screen.findByRole('list', { name: 'Club members' });
      expect(screen.queryByRole('table')).toBeNull();
      const rows = within(list).getAllByRole('listitem');
      expect(rows.length).toBe(sampleData().members.length);
      for (const row of rows) expect(row.className).toContain('min-h-hit');
      expect(within(list).getByText('Ruth Keller')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('focuses the new page heading on a route change and marks the current tab', async () => {
    renderApp();
    await signIn();
    go('#/stands');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Stands and zones' });
    await vi.waitFor(() => expect(document.activeElement).toBe(heading));
    const nav = screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });
    expect(
      within(nav).getByRole('link', { name: 'Stands and zones' }).getAttribute('aria-current'),
    ).toBe('page');
    const current = within(nav)
      .getAllByRole('link')
      .filter((link) => link.hasAttribute('aria-current'));
    expect(current.map((link) => link.textContent)).toEqual(['Stands and zones']);
    // The selected item is on --accent (data-active), never orange (redesign spec 6.1).
    expect(within(nav).getByRole('link', { name: 'Stands and zones' }).dataset.active).toBe('true');
  });

  it('announces loading as a status and offers a skip link to the page', async () => {
    renderApp();
    await signIn();
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#main',
    );
    expect(document.getElementById('main')?.tagName).toBe('MAIN');
    // Its own container: the signed-in page may still be showing its own loading status.
    const { container } = render(<Loading />);
    expect(within(container).getByRole('status').textContent).toBe(LOADING_LABEL);
  });

  it('lays out each billing choice as a row of one list', async () => {
    renderApp({ ...sampleData(), subscription: null });
    await signIn();
    go('#/billing');
    const yearly = await screen.findByRole('radio', { name: /Yearly/ });
    const group = yearly.closest('[role="radiogroup"]') as HTMLElement;
    expect(group.getAttribute('aria-labelledby')).toBeTruthy();
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });
});
