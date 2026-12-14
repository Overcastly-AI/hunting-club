import { render, screen } from '@testing-library/react';
import { ClubMap } from '../map/ClubMap';
import { slot } from '../map/slots';
import { laidOutAs } from './mapChrome';

/** Stands only (no line or areas), so the stands are the bounds the map fits. */
export const WEST = {
  id: 'w',
  name: 'West Ladder',
  type: 'ladder' as const,
  lat: 40,
  lon: -90,
  active: true,
};
export const EAST = {
  id: 'e',
  name: 'East Ridge Box Blind',
  type: 'ground_blind' as const,
  lat: 40.004,
  lon: -89.97,
  active: false,
};

/** The club map of WEST and EAST at `width` by `height`: its stands. */
export function drawStands(width: number, height: number) {
  laidOutAs(width, height);
  render(<ClubMap zones={[]} stands={[WEST, EAST]} label="Stands" />);
  const map = screen.getByRole('img', { name: 'Stands' });
  return [...map.querySelectorAll(slot('stand'))];
}
