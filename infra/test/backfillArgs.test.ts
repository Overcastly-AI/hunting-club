// The billing backfill's command line (src/backfill/billingArgs.ts): which environment and clubs,
// and only a Stripe test-mode key.
import { isTestModeKey, parseBackfillArgs } from '../src/backfill/billingArgs';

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
