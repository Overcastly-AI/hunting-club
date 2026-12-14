// @vitest-environment node
// The browser checks' shot list (scripts/shoot): which pages, windows and themes the run takes.
// A shot whose `only` names no window it is taken at would silently never run.
import { SHOTS } from '../../scripts/shoot/shots';
import { THEMES } from '../../scripts/shoot/types';
import { CLUB_VIEWPORTS, takenAt, VIEWPORTS, viewportsFor } from '../../scripts/shoot/viewports';

const THEME_KEYS = Object.keys(THEMES) as (keyof typeof THEMES)[];
const takes = (shot: (typeof SHOTS)[number]) =>
  viewportsFor(shot).flatMap((viewport) =>
    THEME_KEYS.filter((theme) => takenAt(shot, viewport, theme)).map(
      (theme) => `${viewport.name} ${theme}`,
    ),
  );

it('names every shot once', () => {
  const names = SHOTS.map((shot) => shot.name);
  expect(new Set(names).size).toBe(names.length);
});

it('takes every shot at least once', () => {
  for (const shot of SHOTS) expect(takes(shot), shot.name).not.toEqual([]);
});

it('takes every My club state at the My club windows unless the shot names its own', () => {
  for (const shot of SHOTS.filter((s) => s.hash === '#/club'))
    expect(shot.viewports, shot.name).toBeDefined();
  const myClub = SHOTS.find((shot) => shot.name === 'my-club')!;
  expect(myClub.viewports).toBe(CLUB_VIEWPORTS);
});

it('takes the default windows in both themes, their phones in the dark theme only', () => {
  const roster = SHOTS.find((shot) => shot.name === 'roster')!;
  const phone = VIEWPORTS.find((v) => v.touch && (!v.pages || v.pages.includes('#/roster')));
  expect(takes(roster)).toEqual(['1280 dark', '1280 light', '390 dark', '390 light']);
  expect(phone).toBeUndefined();
  const stands = SHOTS.find((shot) => shot.name === 'stands')!;
  expect(takes(stands)).toContain('iphone15-landscape dark');
  expect(takes(stands)).not.toContain('iphone15-landscape light');
});

it('holds a shot to the widths and themes its `only` names', () => {
  const billing = SHOTS.find((shot) => shot.name === 'billing-active')!;
  expect(takes(billing)).toEqual(['1280 dark']);
});
