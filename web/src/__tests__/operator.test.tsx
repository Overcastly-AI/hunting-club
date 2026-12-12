// The Operator area (operators only, GET /operator/me): where it shows in the shell, and its
// contact messages, read-only, newest first, a page at a time.
import { formatClockTime, OPERATOR_PAGING } from '@huntclub/shared';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { NOT_FOUND_TITLE } from '../pages/NotFound';
import { OPERATOR_COPY } from '../pages/operatorCopy';
import { formatLocalDay } from '../format';
import { ADMIN_NAV_LABEL, OPERATOR_GROUP, TAB_BAR_LABEL } from '../shell/Shell';
import { MORE_LABEL } from '../shell/tabBar';
import { renderSignedIn } from '../testing/app';
import { type FakeClubData, sampleContactMessages, sampleData } from '../testing/fakeClubApi';

const AT = Date.parse('2026-12-11T15:00:00.000Z');
const nav = () => screen.getByRole('navigation', { name: ADMIN_NAV_LABEL });

function asOperator(count = 3): FakeClubData {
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
    expect(await screen.findByRole('heading', { level: 1, name: NOT_FOUND_TITLE })).toBeTruthy();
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

  it('shows older messages a page at a time until there are none', async () => {
    const total = OPERATOR_PAGING.pageSize + 2;
    await renderSignedIn(asOperator(total), '#/operator');
    expect(within(messageList()).getAllByRole('listitem')).toHaveLength(OPERATOR_PAGING.pageSize);
    fireEvent.click(screen.getByRole('button', { name: OPERATOR_COPY.older }));
    await waitFor(() => expect(within(messageList()).getAllByRole('listitem')).toHaveLength(total));
    expect(screen.queryByRole('button', { name: OPERATOR_COPY.older })).toBeNull();
  });

  it('says what will show there when there are none yet', async () => {
    await renderSignedIn({ ...asOperator(), contactMessages: [] }, '#/operator');
    expect(screen.getByRole('heading', { name: OPERATOR_COPY.emptyTitle })).toBeTruthy();
    expect(screen.getByText(OPERATOR_COPY.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: OPERATOR_COPY.older })).toBeNull();
  });
});
