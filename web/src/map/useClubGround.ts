import { type ThemeName } from '@huntclub/design';
import { mapCredits, mapPackPath, overlayOpacity, type LayerChoices } from '@huntclub/shared';
import { useEffect, useMemo, useState } from 'react';
import { type ClubMapProps } from './clubMapProps';
import { NO_PACKS } from './clubMapLayout';
import { groundOf } from './groundStyle';
import { onPackUnreadable, type ReadyPack } from './packProtocol';
import { type PlanExtent } from './usePlanExtent';

/**
 * The club's packs that can be read: a pack whose archive cannot be read (packProtocol: a 404,
 * not an archive) is drawn without, and the map says so (`packUnreadable`, PACK_UNREADABLE)
 * rather than failing tile after tile.
 */
function useReadablePacks(packs: readonly ReadyPack[] = NO_PACKS) {
  const packPaths = packs.map(mapPackPath).join('|');
  const [unreadablePaths, setUnreadablePaths] = useState<readonly string[]>([]);
  useEffect(
    () =>
      packPaths
        ? onPackUnreadable((path) => {
            if (packPaths.split('|').includes(path))
              setUnreadablePaths((was) => (was.includes(path) ? was : [...was, path]));
          })
        : undefined,
    [packPaths],
  );
  const readable = packs.filter((p) => !unreadablePaths.includes(mapPackPath(p)));
  return { readable, packUnreadable: readable.length < packs.length };
}

/**
 * The ground MapLibre draws: the style and the club over it, made again only when one of them
 * changes (never as the map moves); the zone lit up; and the footer's credit: every source
 * drawn now (the layers on, the pack under them, the terrain while tilted), each credited once.
 */
export function useClubGround(
  props: ClubMapProps,
  choices: LayerChoices,
  extent: Pick<PlanExtent, 'zones' | 'lines'>,
  look: { theme: ThemeName; tilted: boolean },
) {
  const { zones, lines } = extent;
  const { theme, tilted } = look;
  const { readable, packUnreadable } = useReadablePacks(props.packs);
  const readableKey = readable.map(mapPackPath).join('|');
  const zoneOpacity = overlayOpacity(choices, 'areas');
  const hotZoneId = props.hotZoneId ?? null;
  const clubKey = JSON.stringify([zones.map((a) => [a.id, a.boundary]), lines, hotZoneId]);
  const ground = useMemo(
    () =>
      groundOf(props.layers ?? null, readable, theme, !!props.backdrop, tilted, {
        zones,
        lines,
        hotZoneId,
        zoneOpacity,
        // The club's own marks in the map style's theme (Night Scout, Red light), as the app's.
        theme,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content (readableKey, clubKey) so new arrays with the same places keep the same ground
    [props.layers, readableKey, theme, props.backdrop, tilted, clubKey, zoneOpacity],
  );
  const credits = mapCredits(props.layers ?? null, { pack: ground.packBasemap ?? null, tilted });
  const hotZone = zones.find((a) => a.id === hotZoneId);
  return { ground, credits, hotZone, packUnreadable };
}
