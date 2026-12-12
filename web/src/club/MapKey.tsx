import { MAP_STYLE_ATTRIBUTE, THEME_ATTRIBUTE } from '@huntclub/design';
import { cn } from '@huntclub/ui/lib/utils';
import { ChevronDown } from 'lucide-react';
import { type ReactNode } from 'react';
import { type useMapDrawing } from '../map/basemap';
import { panelSection } from '../map/classes';
import { PropertyLine, ZoneShape } from '../map/mapShapes';
import { StandMarker } from '../map/StandMarker';
import { listRow } from '../shell/listRow';

/** Each mark the map key shows, drawn as the map draws it (its style's ground, theme, picture). */
function mapKeyRows(drawing: ReturnType<typeof useMapDrawing>) {
  const swatch = (children: ReactNode) => (
    <svg
      {...{ [THEME_ATTRIBUTE]: drawing.theme, [MAP_STYLE_ATTRIBUTE]: drawing.style }}
      className="shrink-0 rounded-sm bg-(--map-style-ground)"
      width={48}
      height={32}
      viewBox="0 0 48 32"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  const marker = (ring: boolean) =>
    swatch(
      <g transform="translate(24 16)">
        <StandMarker type="ladder" size={20} ring={ring} />
      </g>,
    );
  const rows: { key: string; mark: ReactNode; label: string }[] = [
    { key: 'line', mark: swatch(<PropertyLine d="M4 26 L16 6 L44 10" />), label: 'Property line' },
    {
      key: 'zone',
      mark: swatch(<ZoneShape d="M6 6 H42 V26 H6 Z" zone={drawing.picture.zone} />),
      label: 'Club zone',
    },
    { key: 'stand', mark: marker(false), label: 'Stand' },
    { key: 'selected', mark: marker(true), label: 'Stand you opened' },
  ];
  return rows;
}

/**
 * The map key: what each mark on the map means, folded away under one row so the panel keeps
 * its room. The marks are the map's own (PropertyLine, ZoneShape, StandMarker), drawn as the map
 * draws them: on its style's ground, in its theme and picture (Red light's reds), so they match.
 */
export function MapKey(props: { drawing: ReturnType<typeof useMapDrawing> }) {
  const rows = mapKeyRows(props.drawing);
  return (
    <details className={cn(panelSection, 'group/key py-2')}>
      <summary
        className={cn(
          listRow,
          '-mx-2 w-[calc(100%+1rem)] cursor-pointer list-none text-section-head text-muted-foreground [&::-webkit-details-marker]:hidden',
        )}
      >
        <span className="flex-1">Map key</span>
        <ChevronDown aria-hidden className="transition-transform group-open/key:rotate-180" />
      </summary>
      <ul className="m-0 grid list-none p-0">
        {rows.map((row) => (
          <li key={row.key} className="flex min-h-list-row items-center gap-3 text-body">
            {row.mark}
            <span>{row.label}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
