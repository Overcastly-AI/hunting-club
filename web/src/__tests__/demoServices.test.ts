// The demo's scenarios (demoServices.ts) as the club service answers them: each club plan, and
// the people, places and operator data the screenshots and design review rely on.
import { DAY_MS } from '@huntclub/shared';
import { sampleData, samplePilotPlan } from '@huntclub/shared/memoryClub';
import { demoServices } from '../demo/demoServices';
import type { DemoScenario } from '../demo/demoScenarios';

const NOW = Date.parse('2027-03-01T12:00:00.000Z');
const api = (scenario: DemoScenario) => demoServices(scenario, NOW).api!;
const daysFromNow = (iso: string) => (Date.parse(iso) - NOW) / DAY_MS;

describe("the demo's club plans", () => {
  it.each([
    ['trial', 'trialing', 'year', false, 2],
    ['freeTrial', 'trialing', 'year', false, 10],
    ['ending', 'active', 'month', true, 12],
    ['pastDue', 'past_due', 'month', false, -2],
    ['canceled', 'canceled', 'year', false, -20],
  ] as const)('%s: %s, billed each %s', async (scenario, status, interval, ending, days) => {
    const sub = (await api(scenario).getSubscription())!;
    expect(sub).toMatchObject({ status, interval });
    expect(sub.cancelAtPeriodEnd ?? false).toBe(ending);
    expect(daysFromNow(sub.paidThrough!)).toBe(days);
  });

  it('active bills yearly; comp is the pilot plan; none, noPlans and pilot have no plan', async () => {
    expect(await api('active').getSubscription()).toMatchObject({ interval: 'year' });
    const sample = sampleData().subscription!;
    expect(await api('comp').getSubscription()).toEqual(samplePilotPlan(sample, NOW));
    for (const scenario of ['none', 'noPlans', 'pilot'] as const)
      expect(await api(scenario).getSubscription()).toBeNull();
    expect(await api('noPlans').listPlans()).toEqual([]);
    expect(await api('none').listPlans()).toHaveLength(1);
  });
});

describe("the demo's club", () => {
  it('has people with radios, an admin besides the sample one and a guest whose pass ends soon', async () => {
    const members = await api('active').listMembers();
    expect(members.map((m) => m.displayName).slice(3)).toEqual([
      'Marcus Webb',
      'Tom Avery',
      'June Hadley',
      'Lena Suggs',
      'Cal Reed',
    ]);
    expect(members.find((m) => m.displayName === 'June Hadley')?.role).toBe('admin');
    const guest = members.find((m) => m.displayName === 'Cal Reed')!;
    expect(daysFromNow(guest.expiresAt!)).toBe(3);
    expect(await api('alone').listMembers()).toHaveLength(1);
    expect(await api('active').listInvites()).toHaveLength(1);
  });

  it.each([
    ['active', 2, 3],
    ['noLine', 0, 0],
    ['smallZone', 3, 3],
    ['zoneProblem', 3, 3],
    ['oneStand', 2, 1],
    ['fiveStands', 2, 5],
  ] as const)('%s: %i zones and %i stands', async (scenario, zones, stands) => {
    expect(await api(scenario).listZones()).toHaveLength(zones);
    expect(await api(scenario).listStands()).toHaveLength(stands);
  });

  it('gives the operator scenarios their messages, and the clubs scenarios more clubs', async () => {
    expect(await api('operator').isOperator()).toBe(true);
    expect((await api('operator').listContactMessages()).messages.length).toBeGreaterThan(0);
    expect((await api('operatorEmpty').listContactMessages()).messages).toEqual([]);
    expect(await api('active').isOperator()).toBe(false);
    expect(await api('clubs').listMyClubs()).toHaveLength(3);
    expect(await api('clubLimit').listMyClubs()).toHaveLength(3);
    expect(await api('noClub').getClub()).toBeNull();
  });
});
