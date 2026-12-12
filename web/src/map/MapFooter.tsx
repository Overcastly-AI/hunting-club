import { mapChrome } from '@huntclub/design';
import { creditHasInfo, scaleBar, type CreditId } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import { useLayoutEffect, useRef } from 'react';
import { haloText, mapFade } from './classes';
import { type Projection } from './plan';
import { MAP_SLOTS } from './slots';
import { LABEL } from './mapLabels';
import {
  CREDIT_LINE_HEIGHT,
  FOOTER_BASELINE,
  FOOTER_GAP,
  SCALE,
  SCALE_BACKING,
} from './footerGeometry';
import { useCreditFit } from './useCreditFit';
import { CreditInfo, creditRise } from './CreditInfo';

/**
 * The footer line (redesign spec 6.4): the scale bar and its length on a translucent backing
 * (mapChrome.scale.backing, so they read where place labels run under them), then the credit on
 * the map's halo, all in the map style's picture (`--map-style-*`, never the page's theme), bottom left (no scale holds across a tilted map: only
 * the credit then). The credit takes one line, never under 13 px; where even the short credit
 * does not fit it collapses to "©" and an info button listing every credit. A sheet over the map lifts it by --map-footer-lift (MapSheet sets it, live while
 * dragging), so it rides the sheet's top with the clearance under it; beside a side sheet it
 * moves right (--map-footer-shift).
 */
export function MapFooter(props: {
  credits: readonly CreditId[];
  tilted: boolean;
  projection: Projection;
  width: number;
  /** Beside a side sheet, how far right it sits (--map-footer-shift), px. */
  shift: number;
  height: number;
}) {
  const { projection, width, height, tilted } = props;
  const scale = scaleBar(projection.metresPerPx, SCALE.maxWidth);
  const labelX = scale.length + FOOTER_GAP.label;
  const credit = useCreditFit(
    props.credits,
    tilted ? null : scale.label,
    tilted ? 0 : labelX,
    width,
    props.shift,
  );
  const bar = `M0 ${-SCALE.tick} V0 H${scale.length.toFixed(1)} V${-SCALE.tick}`;
  const ride =
    'transition-[opacity,visibility,translate] [translate:var(--map-footer-shift,0px)_calc(-1*var(--map-footer-lift,0px))] in-data-sheet-dragging:transition-none';
  const { lines } = credit.fit;
  const svg = useRef<SVGSVGElement>(null);
  const rise = creditRise(lines.length, creditHasInfo(credit.fit));
  useLayoutEffect(() => {
    // The legend chips stack above the credit (MapLegend): set on the map's box they share.
    svg.current?.parentElement?.style.setProperty('--map-credit-rise', `${rise}px`);
  }, [rise]);
  return (
    <>
      <svg
        ref={svg}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
      >
        <g
          data-slot={MAP_SLOTS.footer}
          transform={`translate(${mapChrome.inset} ${height - FOOTER_BASELINE})`}
          className={cn(mapFade, 'pointer-events-none', ride)}
        >
          {tilted ? null : (
            <>
              <rect
                data-slot={MAP_SLOTS.scaleBacking}
                x={-SCALE.backing.pad}
                y={-SCALE_BACKING.top}
                width={labelX + credit.labelWidth + 2 * SCALE.backing.pad}
                height={SCALE_BACKING.top + SCALE_BACKING.bottom}
                rx={SCALE.backing.radius}
                className="fill-(--map-style-backing)"
              />
              <path
                d={bar}
                className="fill-none stroke-(--map-style-halo) [stroke-linejoin:round]"
                strokeWidth={SCALE.stroke + 2 * LABEL.text.halo}
              />
              <path
                d={bar}
                className="fill-none stroke-(--map-style-text)"
                strokeWidth={SCALE.stroke}
              />
              <text
                x={labelX}
                y={0}
                className={cn(haloText, 'text-small font-medium tabular-nums')}
              >
                {scale.label}
              </text>
            </>
          )}
          {lines.length ? (
            <text
              data-slot={MAP_SLOTS.credit}
              data-credit={credit.fit.form}
              x={credit.left}
              y={0}
              className={cn(haloText, 'text-small font-medium')}
            >
              {lines.map((line, i) => (
                <tspan key={i} x={credit.left} y={-(lines.length - 1 - i) * CREDIT_LINE_HEIGHT}>
                  {line}
                </tspan>
              ))}
            </text>
          ) : null}
          {/* Measures the footer's words in its own font (useCreditFit); never seen. */}
          <text
            ref={credit.measureRef}
            visibility="hidden"
            className="text-small font-medium tabular-nums"
          />
        </g>
      </svg>
      {creditHasInfo(credit.fit) ? (
        <CreditInfo
          credits={props.credits}
          collapsed={credit.fit.form === 'collapsed'}
          left={mapChrome.inset + credit.infoLeft}
        />
      ) : null}
    </>
  );
}
