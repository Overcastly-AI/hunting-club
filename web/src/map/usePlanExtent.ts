import { FOOTER_ROW } from '@huntclub/design';
import { polygonBounds, type LayerChoices } from '@huntclub/shared';
import { useMemo } from 'react';
import { type Size } from '../components/useElementSize';
import { type ClubMapProps } from './clubMapProps';
import { NO_PROPERTIES, openInsets } from './clubMapLayout';
import { groundBounds } from './plan';

/** What the plan draws (with the layers `choices` on) and the room it fits into. */
export function usePlanExtent(props: ClubMapProps, size: Size, choices: LayerChoices) {
  const interactive = props.interactive ?? false;
  const footer = (typeof props.footer === 'function' ? props.footer(size) : props.footer) ?? 0;
  // The club's ground (its property lines, else its zones and stands): the map opens fitted to
  // it, and Fit property frames it again, or the property picked alone.
  const properties = props.properties ?? NO_PROPERTIES;
  const lines = useMemo(() => properties.map((p) => p.boundary), [properties]);
  const bounds = groundBounds({ ...props, lines });
  const selectedProperty = properties.find((p) => p.id === props.selectedPropertyId);
  const fitTo = selectedProperty ? polygonBounds(selectedProperty.boundary) : bounds;
  const zones = choices.on.areas ? props.zones : [];
  const stands = choices.on.stands ? props.stands : [];
  // The plan fits clear of the icon stack and above the footer line.
  const given = typeof props.insets === 'function' ? props.insets(size) : props.insets;
  const footerRoom = footer + FOOTER_ROW;
  const insets = openInsets(given, interactive && !props.editing, footerRoom);
  return { footer, footerRoom, insets, properties, lines, bounds, fitTo, zones, stands };
}

export type PlanExtent = ReturnType<typeof usePlanExtent>;
