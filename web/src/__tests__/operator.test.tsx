// The Operator area (operators only, GET /operator/me): where it shows in the shell, and its
// contact messages, read-only, newest first, a page at a time; and the site's visit counts.
import {
  formatClockTime,
  loadFailedMessage,
  OPERATOR_PAGING,
  PAGE_NOT_FOUND,
} from '@huntclub/shared';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OPERATOR_COPY } from '../pages/operatorCopy';
import { formatLocalDay } from '../format';
import { OPERATOR_GROUP, TAB_BAR_LABEL } from '../shell/shellNav';
import { MORE_LABEL } from '../shell/tabBar';
import { renderSignedIn } from '../testing/app';
import {
  sampleContactMessages,
  sampleData,
  sampleSiteVisits,
  siteVisitsReport,
} from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { nav } from '../testing/shell';

const AT = Date.parse('2026-12-11T15:00:00.000Z');

function asOperator(count = 3): MemoryClubData {
  return { ...sampleData(), operator: true, contactMessages: sampleContactMessages(AT, count) };
}

const messageList = () => screen.getByRole('list', { name: OPERATOR_COPY.messages });

describe('Operator area in the shell', () => {
  it('is hidden from a club admin who is not an operator', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    expect(within(nav()).queryByText(OPERATOR_GROUP)).toBeNull();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: TAB_BAR_LABEL })).getByRole('button', {
        name: MORE_LABEL,
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    expect(within(sheet).queryByRole('link', { name: 'Operator' })).toBeNull();
  });

  it('shows operators their own group in the sidebar and a section in the More sheet', async () => {
    await renderSignedIn(asOperator(), '#/harvests');
    const link = await within(nav()).findByRole('link', { name: 'Operator' });
    expect(link.getAttribute('href')).toBe('#/operator');
    // Its group's label, and the link's own name.
    expect(within(nav()).getAllByText(OPERATOR_GROUP)).toHaveLength(2);
    fireEvent.click(
      within(screen.getByRole('navigation', { name: TAB_BAR_LABEL })).getByRole('button', {
        name: MORE_LABEL,
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: MORE_LABEL });
    const section = within(sheet).getByRole('region', { name: OPERATOR_GROUP });
    expect(within(section).getByRole('link', { name: 'Operator' })).toBeTruthy();
  });

  it('is Page not found for anyone else who types its address', async () => {
    await renderSignedIn(sampleData(), '#/operator');
    expect(await screen.findByRole('heading', { level: 1, name: PAGE_NOT_FOUND })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: OPERATOR_COPY.messages })).toBeNull();
  });
});

describe('Contact messages', () => {
  it('lists them newest first: when, who, their address to reply to, and their words', async () => {
    const data = asOperator(3);
    const [newest] = data.contactMessages!;
    const { container } = await renderSignedIn(data, '#/operator');
    const entries = within(messageList()).getAllByRole('listitem');
    expect(entries).toHaveLength(3);
    const first = within(entries[0]!);
    expect(first.getByRole('heading', { level: 3, name: newest!.name })).toBeTruthy();
    expect(first.getByRole('link', { name: newest!.email }).getAttribute('href')).toBe(
      `mailto:${newest!.email}`,
    );
    expect(first.getByText(newest!.message)).toBeTruthy();
    const time = entries[0]!.querySelector('time')!;
    expect(time.getAttribute('datetime')).toBe(newest!.createdAt);
    expect(time.textContent).toContain(formatLocalDay(newest!.createdAt));
    expect(time.textContent).toContain(formatClockTime(new Date(newest!.createdAt)));
    // Read-only: no button but the shell's own.
    expect(within(messageList()).queryByRole('button')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Contact messages, a page at a time', () => {
  it('shows older messages a page at a time until there are none', async () => {
    const total = OPERATOR_PAGING.pageSize + 2;
    await renderSignedIn(asOperator(total), '#/operator');
    expect(within(messageList()).getAllByRole('listitem')).toHaveLength(OPERATOR_PAGING.pageSize);
    fireEvent.click(screen.getByRole('button', { name: OPERATOR_COPY.older }));
    await waitFor(() => expect(within(messageList()).getAllByRole('listitem')).toHaveLength(total));
    expect(screen.queryByRole('button', { name: OPERATOR_COPY.older })).toBeNull();
  });

  it('says why older messages did not load, and loads them on the next try', async () => {
    const total = OPERATOR_PAGING.pageSize + 2;
    const { client } = await renderSignedIn(asOperator(total), '#/operator');
    const offline = new TypeError('Failed to fetch');
    vi.spyOn(client, 'listContactMessages').mockRejectedValueOnce(offline);
    const older = () => screen.getByRole('button', { name: OPERATOR_COPY.older });
    fireEvent.click(older());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(loadFailedMessage('older messages', offline));
    expect(within(messageList()).getAllByRole('listitem')).toHaveLength(OPERATOR_PAGING.pageSize);
    fireEvent.click(older());
    await waitFor(() => expect(within(messageList()).getAllByRole('listitem')).toHaveLength(total));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says what will show there when there are none yet', async () => {
    await renderSignedIn({ ...asOperator(), contactMessages: [] }, '#/operator');
    expect(screen.getByRole('heading', { name: OPERATOR_COPY.emptyTitle })).toBeTruthy();
    expect(screen.getByText(OPERATOR_COPY.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: OPERATOR_COPY.older })).toBeNull();
  });
});

type SiteVisits = ReturnType<typeof sampleSiteVisits>;

/** The pages table: each page's views over the span, most first, its days as a strip. */
function expectPages(section: HTMLElement, report: SiteVisits) {
  const totals = new Map<string, number>();
  for (const day of report.days) {
    for (const { path, views } of day.paths) totals.set(path, (totals.get(path) ?? 0) + views);
  }
  const ranked = [...totals].sort((a, b) => b[1] - a[1]);
  const pages = within(section).getByRole('table', { name: OPERATOR_COPY.pagesCaption });
  const rows = within(pages).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(totals.size);
  // Most viewed first, with its total.
  const [topPath, topViews] = ranked[0]!;
  expect(within(rows[0]!).getByText(topPath)).toBeTruthy();
  expect(within(rows[0]!).getByText(topViews.toLocaleString('en-US'))).toBeTruthy();
  // A strip of every day in the span, named for a screen reader.
  const strip = within(rows[0]!).getByRole('img');
  expect(strip.getAttribute('aria-label')).toMatch(/^Busiest day /);
  expect(strip.querySelectorAll('rect')).toHaveLength(report.days.length);
  // The invite page is a count only.
  expect(within(pages).getByText(OPERATOR_COPY.invitePage)).toBeTruthy();
  // The sum of every page.
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  expect(within(section).getByText(sum.toLocaleString('en-US'))).toBeTruthy();
}

/** A tally table's rows below its header, as text (name and count). */
const tallyRows = (section: HTMLElement, caption: string) =>
  within(within(section).getByRole('table', { name: caption }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.textContent);

/** The sites that sent visitors, the shared links, and the pages beta list forms came from. */
function expectSources(section: HTMLElement, report: SiteVisits) {
  expect(tallyRows(section, OPERATOR_COPY.referrersCaption)).toEqual(
    report.referrers.map((r) => `${r.host}${r.views.toLocaleString('en-US')}`),
  );
  // Shared links (launch order B3): every source tag, said as where it was shared, most first.
  expect(tallyRows(section, OPERATOR_COPY.shareLinksCaption)).toEqual(
    [...report.shareLinks]
      .sort((a, b) => b.views - a.views)
      .map((r) => `${OPERATOR_COPY.shareSources[r.share]}${r.views}`),
  );
  // Beta list sign-ups by page (launch order S9): every page with a form, most first.
  expect(tallyRows(section, OPERATOR_COPY.formSourcesCaption)).toEqual(
    [...report.formSources]
      .sort((a, b) => b.sends - a.sends)
      .map((r) => `${OPERATOR_COPY.formPages[r.source]}${r.sends}`),
  );
}

describe('Site visits', () => {
  it('shows each page’s views over the span, most first, its days as a strip, and the sites that sent visitors', async () => {
    const report = sampleSiteVisits(new Date(AT));
    const { container } = await renderSignedIn(
      { ...asOperator(), siteVisits: report },
      '#/operator',
    );
    const section = await screen.findByRole('region', { name: OPERATOR_COPY.visits });
    expect(within(section).getByText(OPERATOR_COPY.visitsNote)).toBeTruthy();
    expectPages(section, report);
    expectSources(section, report);
    // Read-only: no button inside but the tables' sort headers.
    for (const button of within(section).queryAllByRole('button')) {
      expect(button.closest('th')).not.toBeNull();
    }
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Site visits, none counted or not an operator', () => {
  const visitsSection = () => screen.getByRole('region', { name: OPERATOR_COPY.visits });

  it('says what will show there when nothing has been counted yet', async () => {
    const { container } = await renderSignedIn(
      { ...asOperator(), siteVisits: siteVisitsReport(new Date(AT), 30, () => []) },
      '#/operator',
    );
    await waitFor(() => visitsSection());
    expect(
      within(visitsSection()).getByRole('heading', { name: OPERATOR_COPY.emptyVisitsTitle }),
    ).toBeTruthy();
    expect(within(visitsSection()).getByText(OPERATOR_COPY.emptyVisits)).toBeTruthy();
    expect(within(visitsSection()).queryByRole('table')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('is not shown to anyone else who types the address', async () => {
    await renderSignedIn(
      { ...sampleData(), siteVisits: sampleSiteVisits(new Date(AT)) },
      '#/operator',
    );
    await screen.findByRole('heading', { level: 1, name: PAGE_NOT_FOUND });
    expect(screen.queryByRole('region', { name: OPERATOR_COPY.visits })).toBeNull();
  });
});
