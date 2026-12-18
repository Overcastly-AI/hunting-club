import { statusBarStyleOf, uiThemes } from '..';
import { systemSchemeOf } from '../statusBar';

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

describe('systemSchemeOf', () => {
  it('asks the phone for dark in red light, else leaves the phone its own setting', () => {
    expect(systemSchemeOf('red')).toBe('dark');
    expect(systemSchemeOf('dark')).toBe('unspecified');
    expect(systemSchemeOf('light')).toBe('unspecified');
  });
});
