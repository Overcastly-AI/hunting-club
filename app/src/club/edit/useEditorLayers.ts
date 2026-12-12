import { CLUB_MAP_LAYER_CHOICES, type LayerChoices } from '@huntclub/shared';
import { useState } from 'react';

import { clubPacksFor } from '../../map/clubGround';
import { useLegendChoices } from '../../map/useLegendChoices';
import { useMapStyleThemes } from '../../map/useMapStyle';
import { useClubMapPacks } from '../ClubProvider';

/**
 * The club map editor's layers: the shared picker, opening on Hybrid (the photos with states,
 * counties, towns and roads named) so an admin can find the land. They last while the editor is
 * open. The map draws from the club's own packs for the basemap.
 */
export function useEditorLayers(clubId: string) {
  const [choices, setStoredChoices] = useState<LayerChoices>(CLUB_MAP_LAYER_CHOICES);
  const legends = useLegendChoices(choices, setStoredChoices);
  const ownPacks = useClubMapPacks().filter((pack) => pack.clubId === clubId);
  const basemapPacks = clubPacksFor(ownPacks, choices.basemap);
  // The map's style: its marks and words draw in it, the surfaces over it in its theme.
  const styled = useMapStyleThemes(choices, basemapPacks);
  return { choices, ...legends, ownPacks, basemapPacks, ...styled };
}

export type EditorLayers = ReturnType<typeof useEditorLayers>;
