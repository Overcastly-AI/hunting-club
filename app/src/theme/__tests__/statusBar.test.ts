import { statusBarStyleOf, uiThemes } from '..';

describe('statusBarStyleOf', () => {
  it('draws dark icons on daylight and light icons on the field theme', () => {
    expect(statusBarStyleOf(uiThemes.light)).toBe('dark');
    expect(statusBarStyleOf(uiThemes.dark)).toBe('light');
  });

  it('never draws white icons in red light, though its page is dark', () => {
    expect(uiThemes.red.colorScheme).toBe('dark');
    expect(statusBarStyleOf(uiThemes.red)).toBe('dark');
  });
});
