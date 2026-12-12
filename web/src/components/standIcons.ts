import { LADDER_STAND_GLYPH, LADDER_STAND_GLYPH_NAME } from '@huntclub/design/standGlyph';
import {
  STAND_TYPE_ICON_NAMES,
  type StandType,
  type StandTypeIconName,
} from '@huntclub/shared/enums';
import { createLucideIcon, Tent, TreePine, type LucideIcon } from 'lucide-react';

/**
 * Lucide's components for the shared stand icon names (the app maps the same names); the ladder
 * stand is the shared glyph (`LADDER_STAND_GLYPH`), drawn as a Lucide icon.
 */
export const STAND_ICON_COMPONENTS: Record<StandTypeIconName, LucideIcon> = {
  TreePine,
  LadderStand: createLucideIcon(LADDER_STAND_GLYPH_NAME, LADDER_STAND_GLYPH),
  Tent,
};

/** A stand type's icon, the same one the app draws. */
export const standIcon = (type: StandType): LucideIcon =>
  STAND_ICON_COMPONENTS[STAND_TYPE_ICON_NAMES[type]];
