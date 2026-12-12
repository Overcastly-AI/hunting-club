// The billing backfill's command line (src/backfill/billingBackfill.ts): which environment and
// clubs, only a Stripe test-mode key, and what it prints. The backfill itself: @huntclub/api
// billingBackfill.db.test.ts.
import { dev } from '../config/dev';
import { secretParameterName } from '../config';
import {
  isTestModeKey,
  parseBackfillArgs,
  runBillingBackfill,
} from '../src/backfill/billingBackfill';

const OAK = '00000000-0000-4000-8000-000000000001';
const PINE = '00000000-0000-4000-8000-000000000002';

describe('parseBackfillArgs', () => {
  it('takes the environment and each club once', () => {
    expect(
      parseBackfillArgs(['--env', 'dev', '--club', OAK, '--club', PINE, '--club', OAK]),
    ).toEqual({ env: 'dev', clubIds: [OAK, PINE] });
  });

  it.each([
    [['--club', OAK], /--env/],
    [['--env', 'dev'], /--club/],
    [['--env', 'dev', '--club', 'oak'], /not a club id: oak/],
    [['--env', 'dev', '--club', OAK, '--table', 't'], /table/],
  ])('refuses %p', (argv, error) => {
    expect(() => parseBackfillArgs(argv)).toThrow(error);
  });
});

describe('isTestModeKey', () => {
  it('takes test-mode secret and restricted keys only', () => {
    expect(isTestModeKey('sk_test_abc')).toBe(true);
    expect(isTestModeKey('rk_test_abc')).toBe(true);
    expect(isTestModeKey('sk_live_abc')).toBe(false);
    expect(isTestModeKey('')).toBe(false);
  });
});

describe('runBillingBackfill', () => {
  const io = (key: string) => {
    const backfill = jest.fn(async (clubId: string) => (clubId === OAK ? 'applied' : 'duplicate'));
    return {
      readSecret: jest.fn(async () => key),
      connect: jest.fn(() => backfill),
      print: jest.fn(),
      backfill,
    };
  };

  it("backfills each club over the environment's table with its Stripe key, printing outcomes", async () => {
    const run = io('sk_test_key');
    await runBillingBackfill(['--env', 'dev', '--club', OAK, '--club', PINE], run);
    expect(run.readSecret).toHaveBeenCalledWith(secretParameterName('dev', 'stripeApiKey'));
    expect(run.connect).toHaveBeenCalledWith(dev, 'sk_test_key');
    expect(run.print.mock.calls).toEqual([[`${OAK}: applied`], [`${PINE}: duplicate`]]);
    expect(JSON.stringify(run.print.mock.calls)).not.toContain('sk_test_key');
  });

  it('refuses a live key before touching the table', async () => {
    const run = io('sk_live_key');
    await expect(runBillingBackfill(['--env', 'dev', '--club', OAK], run)).rejects.toThrow(
      /not a Stripe test-mode key/,
    );
    expect(run.connect).not.toHaveBeenCalled();
  });
});
