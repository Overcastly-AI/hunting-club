// The Operator area's Pilot clubs (product order item 9): the clubs on a complimentary club plan,
// and the form that gives one, held to the club API's own rules and refusals.
import { compPaidThrough, compPlanDays, type Subscription } from '@huntclub/shared';
import type { MemoryClubData } from '@huntclub/shared/testing';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { formatDate } from '../format';
import { PILOT_COPY } from '../pages/operatorCopy';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';

/** An operator whose club is on `subscription` (null: none yet). */
const asOperator = (subscription: Subscription | null): MemoryClubData => ({
  ...sampleData(),
  operator: true,
  subscription,
});

const section = () => screen.getByRole('region', { name: PILOT_COPY.title });
const field = (label: string) => within(section()).getByLabelText(label);

async function openPilotClubs(data: MemoryClubData) {
  const view = await renderSignedIn(data, '#/operator');
  await screen.findByRole('region', { name: PILOT_COPY.title });
  return view;
}

function grant(clubId: string, until: string) {
  fireEvent.change(field(PILOT_COPY.clubId), { target: { value: clubId } });
  fireEvent.change(field(PILOT_COPY.until), { target: { value: until } });
  fireEvent.click(within(section()).getByRole('button', { name: PILOT_COPY.give }));
}

describe('Pilot clubs', () => {
  it('lists each club on a pilot plan with its last day', async () => {
    const data = sampleData();
    const paidThrough = compPaidThrough(compPlanDays(Date.now()).max);
    const sub = { ...data.subscription!, source: 'comp' as const, paidThrough };
    const { container } = await openPilotClubs(asOperator(sub));
    const list = await within(section()).findByRole('list', { name: PILOT_COPY.listLabel });
    const [entry] = within(list).getAllByRole('listitem');
    expect(within(entry!).getByRole('heading', { level: 3, name: data.club!.name })).toBeTruthy();
    expect(within(entry!).getByText(data.club!.id)).toBeTruthy();
    expect(entry!.querySelector('time')!.textContent).toBe(formatDate(paidThrough));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('gives a club without a plan one, and lists it', async () => {
    const data = asOperator(null);
    const { max } = compPlanDays(Date.now());
    const { container } = await openPilotClubs(data);
    expect(
      await within(section()).findByRole('heading', { name: PILOT_COPY.emptyTitle }),
    ).toBeTruthy();
    const until = field(PILOT_COPY.until);
    expect(until.getAttribute('min')).toBe(compPlanDays(Date.now()).min);
    expect(until.getAttribute('max')).toBe(max);
    grant(data.club!.id, max);
    const day = formatDate(compPaidThrough(max));
    expect(await screen.findByText(PILOT_COPY.given(data.club!.name, day))).toBeTruthy();
    const list = await within(section()).findByRole('list', { name: PILOT_COPY.listLabel });
    expect(within(list).getByRole('heading', { name: data.club!.name })).toBeTruthy();
    expect((field(PILOT_COPY.clubId) as HTMLInputElement).value).toBe('');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Pilot clubs refusals', () => {
  it('names the field to fix before sending a bad ID or a day past the limit', async () => {
    await openPilotClubs(asOperator(null));
    const { max } = compPlanDays(Date.now());
    const tooLate = new Date(Date.parse(`${max}T12:00:00Z`) + 86_400_000).toISOString();
    grant('not-a-club', tooLate.slice(0, 10));
    expect(await within(section()).findByText(PILOT_COPY.badId)).toBeTruthy();
    expect(within(section()).getByText(PILOT_COPY.badDay)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field(PILOT_COPY.clubId)));
    expect(field(PILOT_COPY.clubId).getAttribute('aria-invalid')).toBe('true');
  });

  it('says so when no club has the ID, or the club pays through Stripe', async () => {
    const data = sampleData();
    await openPilotClubs(asOperator(data.subscription));
    const { max } = compPlanDays(Date.now());
    grant('00000000-0000-4000-8000-00000000abcd', max);
    expect(await within(section()).findByText(PILOT_COPY.notFound)).toBeTruthy();
    grant(data.club!.id, max);
    expect(await within(section()).findByText(PILOT_COPY.paying)).toBeTruthy();
    expect(within(section()).getByRole('heading', { name: PILOT_COPY.emptyTitle })).toBeTruthy();
  });
});
