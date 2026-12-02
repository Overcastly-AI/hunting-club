import { devClientLaunchUrl } from '../devClient';

describe('devClientLaunchUrl', () => {
  const url = new URL(devClientLaunchUrl('huntclub', 'http://localhost:8081'));

  it("is the dev launcher's own link, loading the app from the bundler", () => {
    expect(url.protocol).toBe('huntclub:');
    expect(url.host).toBe('expo-development-client');
    expect(url.searchParams.get('url')).toBe('http://localhost:8081');
  });

  it("turns off the dev menu at launch, its tour and its Tools button (the launcher's reserved params)", () => {
    expect(url.searchParams.get('__expo_disable_auto_launch')).toBe('1');
    expect(url.searchParams.get('__expo_disable_onboarding')).toBe('1');
    expect(url.searchParams.get('__expo_disable_fab')).toBe('1');
  });

  it('survives the shell quoting of `am start -d` (no quote in it)', () => {
    expect(devClientLaunchUrl('huntclub', 'http://localhost:8081')).not.toMatch(/'/);
  });
});
