// The club admin's club pages (docs/SPEC.md): the club and its summary, creating a club and what
// a refusal says, the navigation (Page not found, the focused heading, the skip link), and the
// pages on their own paths with no sign-in (Checkout's return, /app).
import {
  ADMIN_PATH,
  APP_NAME,
  CHECKOUT_CONFIRMING,
  CHECKOUT_RETURN_PATHS,
  CLUB_LIMIT_REACHED,
  CLUB_PRICING,
  ClubApiRequestError,
  INITIALS_MAX,
  TEXT_PROBLEMS,
  WEB_DOMAINS,
} from '@huntclub/shared';
import { tabStops } from '@huntclub/ui/testing/kit';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Loading, LOADING_LABEL } from '../components/Loading';
import { Root } from '../Root';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { pageTitle } from '../title';
import { renderApp, servicesFor, signInAt } from '../testing/app';
import { fakeClubClient, offline, sampleData } from '../testing/fakeClubApi';
import { expectFieldError } from '../testing/forms';
import { signIn } from '../testing/shell';

describe('the club', () => {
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
});

describe('creating a club', () => {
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
});

describe('creating a club: what it says after', () => {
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
});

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

describe('navigation', () => {
  it('shows Page not found for an unknown page, with the way back to the app', async () => {
    await signInAt('#/nope');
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

  it('focuses the new page heading on a route change and marks the current tab', async () => {
    await signInAt('#/stands');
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
});

it('announces loading as a status and offers a skip link to the page', async () => {
  renderApp();
  await signIn();
  expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe('#main');
  expect(document.getElementById('main')?.tagName).toBe('MAIN');
  // Its own container: the signed-in page may still be showing its own loading status.
  const { container } = render(<Loading />);
  expect(within(container).getByRole('status').textContent).toBe(LOADING_LABEL);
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
