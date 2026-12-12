import { opacity, type ThemeName } from '@huntclub/design';
import {
  BASEMAP_LAYERS,
  basemapBySource,
  buildMapStyle,
  CLUB_MAP_LAYER_CHOICES,
  packBase,
  packStyle,
  stylePalette,
  type LayerChoices,
  type MapStyle,
  type Basemap,
} from '@huntclub/shared';
import { mapStylePicture } from '@huntclub/shared/clubLayers';
import { withClubLayers, type ClubDrawing } from './clubLayers';
import { packSource, type ReadyPack } from './packProtocol';

/** What MapLibre draws, and what the chrome takes from it. */
interface GroundStyle {
  style: MapStyle;
  /** A light map: the club's lines take their stronger stroke. */
  light: boolean;
  /** The basemap of the club's pack where it is drawn: credited on the footer and in Map data. */
  packBasemap: Basemap | undefined;
}

/**
 * The ground for a map's layer choices (the catalog's style, with the club's pack right above its
 * base when the pack is of that base), else only the pack on its ground (`packStyle`: the sign-in
 * page's sample property, dimmed as a backdrop), in the page's theme; tilted, with the style's
 * terrain and sky. The club's zones and property line are drawn over it (withClubLayers).
 */
export function groundOf(
  layers: LayerChoices | null,
  packs: readonly ReadyPack[],
  theme: ThemeName,
  backdrop: boolean,
  tilted: boolean,
  club: Omit<ClubDrawing, 'light' | 'picture'>,
): GroundStyle {
  const baseOfPack = (pack: ReadyPack) => {
    const basemap = basemapBySource(pack.source);
    return basemap && packBase(basemap.id);
  };
  const [first] = packs;
  const packOn = layers ? BASEMAP_LAYERS[layers.basemap].base : first && baseOfPack(first);
  const base = packOn ?? BASEMAP_LAYERS[CLUB_MAP_LAYER_CHOICES.basemap].base;
  // The packs of the base drawn (one per property), each its own source right above it.
  const drawn = packs.filter((pack) => baseOfPack(pack) === base);
  const clubPacks = drawn.map(packSource);
  const light = stylePalette(base, theme).light;
  const style = layers
    ? buildMapStyle(layers, { theme, clubPacks, ...(tilted ? { tilted } : {}) })
    : packStyle(base, { theme, clubPacks, ...(backdrop ? { opacity: opacity.backdrop } : {}) });
  return {
    style: withClubLayers(style, { ...club, light, picture: mapStylePicture(base, club.theme) }),
    light,
    packBasemap: drawn[0] ? basemapBySource(drawn[0].source) : undefined,
  };
}
