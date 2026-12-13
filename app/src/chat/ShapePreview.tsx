import { mapPlanColors, sharedMark } from '@huntclub/design';
import { SharedShapeKind, type SharedShapeData } from '@huntclub/mesh';
import Svg, { Path, Rect } from 'react-native-svg';

import { useUiTheme } from '../theme';
import { previewPoints } from './shapes';

/**
 * The bubble's small map: the shape on the plan's ground, as the Map tab draws it (solid pink
 * over the dark halo, an area washed, a pin a diamond). No tiles, so it is offline and light in
 * a long thread, the same on iOS and Android. A picture: the bubble reads out what it shows.
 */
export function ShapePreview({ shape }: { shape: SharedShapeData }) {
  const { width, height } = sharedMark.preview;
  const at = previewPoints(shape.points, sharedMark.preview);
  const path = at.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = shape.shape === SharedShapeKind.Area;
  const d = area ? `${path} Z` : path;
  const pin = at[0]!;
  const r = sharedMark.pin / 2;
  const ui = useUiTheme();
  return (
    <Svg width={width} height={height} testID="shape-preview" accessibilityElementsHidden>
      <Rect width={width} height={height} rx={ui.radius.md} fill={mapPlanColors.mapGround} />
      {shape.shape === SharedShapeKind.Pin ? (
        <Path
          d={`M${pin.x} ${pin.y - r} L${pin.x + r} ${pin.y} L${pin.x} ${pin.y + r} L${pin.x - r} ${pin.y} Z`}
          fill={sharedMark.color}
          stroke={sharedMark.halo.color}
          strokeWidth={sharedMark.pinEdge}
        />
      ) : (
        <>
          <Path
            d={d}
            fill={area ? sharedMark.color : 'none'}
            fillOpacity={sharedMark.fillOpacity}
            stroke={sharedMark.halo.color}
            strokeWidth={sharedMark.halo.width}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Path
            d={d}
            fill="none"
            stroke={sharedMark.color}
            strokeWidth={sharedMark.width}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}
