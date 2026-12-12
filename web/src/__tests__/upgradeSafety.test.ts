// The rename to Overcastly (owner decision 2026-12-11) changes only what people see. The admin's
// browser storage keys and its address stay as they were, so a signed-in admin stays signed in and
// keeps the theme, layers and sidebar they chose. Pinned values on purpose.
import { THEME_STORAGE_KEY } from '@huntclub/design';
import { DAWN_PAUSED_KEY } from '@huntclub/design/dawnControl';
import { SECURE_KEYS } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { SIDEBAR_STORAGE_KEY } from '@huntclub/ui/components/sidebar';
import { describe, expect, it } from 'vitest';
import { LAYERS_STORAGE_KEY, LEGACY_BASEMAP_KEY } from '../map/storedMapStyle';

describe('upgrade safety: browser storage keys unchanged by the rename', () => {
  it('keeps every localStorage key and the admin path', () => {
    expect({
      theme: THEME_STORAGE_KEY,
      layers: LAYERS_STORAGE_KEY,
      legacyBasemap: LEGACY_BASEMAP_KEY,
      sidebar: SIDEBAR_STORAGE_KEY,
      dawnPaused: DAWN_PAUSED_KEY,
      refreshToken: SECURE_KEYS.webClubRefreshToken,
    }).toEqual({
      theme: 'hcm-theme',
      layers: 'hcm-layers',
      legacyBasemap: 'hcm-basemap',
      sidebar: 'hcm-sidebar',
      dawnPaused: 'huntclub.dawnPaused',
      refreshToken: 'huntclub.club.refreshToken',
    });
    expect(ADMIN_PATH).toBe('/app/');
  });
});
