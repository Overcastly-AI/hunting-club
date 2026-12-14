// The shell's and sign-in's shots.
import { controlSizes } from '../adminChecks';
import { mapPaneCovered } from '../loadingChecks';
import {
  UI_KIT,
  codeStep,
  collapse,
  openAccount,
  openClubSwitcher,
  openMore,
} from '../pageActions';
import { type Page, type Shot } from '../types';
import { SHELL_PHONES, SHELL_VIEWPORTS, SIGN_IN_MAP_VIEWPORTS } from '../viewports';

/** The shell and sign-in (redesign 1b), measured. */
export const SHELL_SHOTS: readonly Shot[] = [
  // The shell and sign-in (redesign 1b): every SHELL_VIEWPORTS size, both themes, measured.
  ...(
    [
      { name: 'signin', scenario: 'signedOut', hash: '' },
      { name: 'signin-code', scenario: 'signedOut', hash: '', act: codeStep },
      { name: 'shell-my-club', scenario: 'trial', hash: '#/club' },
      { name: 'shell-roster', scenario: 'trial', hash: '#/roster' },
      { name: 'shell-stands', scenario: 'trial', hash: '#/stands' },
      { name: 'shell-billing', scenario: 'trial', hash: '#/billing' },
      { name: 'shell-account', scenario: 'active', hash: '#/roster', act: openAccount },
      { name: 'shell-switcher', scenario: 'active', hash: '#/roster', act: openClubSwitcher },
      // Club settings (UI Director, 2026-12-11): the page, one column of cards.
      { name: 'shell-settings', scenario: 'active', hash: '#/settings' },
      { name: 'ui-kit', scenario: '', hash: '', ...UI_KIT },
    ] satisfies Shot[]
  ).map((shot) => ({
    ...shot,
    viewports: SHELL_VIEWPORTS,
    check: async (page: Page, label: string, problems: string[]) => {
      await controlSizes(page, label, problems);
      await mapPaneCovered(page, label, problems);
    },
    windowOnly: true,
  })),
  // The sign-in map pane at every desktop width: aerial edge to edge, the property framed.
  {
    name: 'signin-map',
    scenario: 'signedOut',
    hash: '',
    viewports: SIGN_IN_MAP_VIEWPORTS,
    check: mapPaneCovered,
    windowOnly: true,
  },
  {
    name: 'shell-more',
    scenario: 'active',
    hash: '#/roster',
    act: openMore,
    viewports: SHELL_PHONES,
    check: controlSizes,
    windowOnly: true,
  },
  {
    name: 'shell-rail',
    scenario: 'trial',
    hash: '#/roster',
    act: collapse,
    viewports: SHELL_VIEWPORTS.slice(0, 1),
    check: controlSizes,
    windowOnly: true,
  },
];
