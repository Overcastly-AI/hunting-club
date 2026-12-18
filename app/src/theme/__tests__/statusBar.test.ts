import { scaleUiText } from '@huntclub/design';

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

describe('statusBarBand', () => {
  it('paints the band behind the status bar ember in red light: its dim hairline red', () => {
    expect(uiThemes.red.statusBarBand).toBe(uiThemes.red.colors.border);
  });

  it('paints no band in the field and daylight themes', () => {
    expect(uiThemes.dark.statusBarBand).toBeNull();
    expect(uiThemes.light.statusBarBand).toBeNull();
  });

  it('keeps the band with a theme scaled to the Text size', () => {
    expect(scaleUiText(uiThemes.red, 2).statusBarBand).toBe(uiThemes.red.statusBarBand);
  });
});
