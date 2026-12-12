import { THEME_ATTRIBUTE, type ThemeName } from '@huntclub/design';
import { createContext, useContext, type ReactNode } from 'react';
import { MAP_SLOTS } from './slots';

/** A layer over the picture: it lets every tap through except on what it marks as a target. */
export function MapLayer(props: {
  width: number;
  height: number;
  label: string;
  children: ReactNode;
}) {
  const { width, height } = props;
  const theme = useContext(GroundTheme);
  return (
    <svg
      data-slot={MAP_SLOTS.layer}
      // Drawn on the ground, so in the map style's theme, as the ground's marks are.
      {...(theme ? { [THEME_ATTRIBUTE]: theme } : {})}
      className="pointer-events-none absolute inset-0 block"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label={props.label}
    >
      {props.children}
    </svg>
  );
}

/**
 * The map style's theme (shared `mapTheme`) for what an editor draws on the ground (MapLayer: its
 * corners, handles and cross), as the ground's own marks take it (`THEME_ATTRIBUTE`).
 */
export const GroundTheme = createContext<ThemeName | null>(null);
