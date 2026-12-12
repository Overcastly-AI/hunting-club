import { mapChrome, sizes } from '@huntclub/design';
import { creditWords, CREDIT_FIT, CREDIT_WORDS, type CreditId } from '@huntclub/shared';
import { Popover, PopoverContent, PopoverTrigger } from '@huntclub/ui/components/popover';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Info } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { haloHtmlText, mapFade } from './classes';
import { MAP_SLOTS } from './slots';
import { CREDIT_LINE_HEIGHT, FOOTER_BASELINE } from './footerGeometry';

/** The credit's info button's 48 px target, centred on the footer line (never below the map). */
const CREDIT_INFO_BOTTOM = Math.max(
  0,
  FOOTER_BASELINE - sizes.minTapTarget / 2 - CREDIT_FIT.px / 3,
);

/**
 * How far the legend chips rise over their place above the footer line (`--map-credit-rise`),
 * px: past a credit's second line, and with an info button, until the chip's own 48 px target
 * clears the button's (UI Director's re-review, 2026-12-06: the chip covered the credit at 390).
 */
export function creditRise(lines: number, info: boolean): number {
  const { footer, legend } = mapChrome;
  const chipBottom = footer.clearance + footer.height + legend.gap;
  const chipHitBelow = (sizes.minTapTarget - legend.line) / 2;
  return Math.max(
    0,
    (lines - 1) * CREDIT_LINE_HEIGHT,
    info ? CREDIT_INFO_BOTTOM + sizes.minTapTarget - chipBottom + chipHitBelow : 0,
  );
}

interface CreditInfoProps {
  credits: readonly CreditId[];
  collapsed: boolean;
  left: number;
}

/**
 * The credit's info button (a 48 px target) on the footer line, after a short credit's last line
 * or, collapsed, as "©" in its place: it opens the list of every credit in full (`creditWords`);
 * their whole words are under Layers' Map data too. It rides the footer with a sheet
 * (--map-footer-lift, --map-footer-shift) as the legend does; its place is a CSS variable set on
 * the element (CSSOM, so the CSP's style-src 'self' holds). Its icon starts at `left`, the target
 * centred on it.
 */
export function CreditInfo(props: CreditInfoProps) {
  const ref = useRef<HTMLDivElement>(null);
  // A short credit's icon sits a gap after its words; the target is centred on the icon.
  const iconLeft = props.collapsed
    ? props.left
    : props.left + (CREDIT_FIT.info - CREDIT_FIT.icon) / 2;
  const left = props.collapsed ? props.left : iconLeft - (sizes.minTapTarget - CREDIT_FIT.icon) / 2;
  useLayoutEffect(() => {
    ref.current?.style.setProperty('--credit-left', `${left}px`);
    ref.current?.style.setProperty('--credit-bottom', `${CREDIT_INFO_BOTTOM}px`);
  }, [left]);
  return (
    <div
      ref={ref}
      data-slot={MAP_SLOTS.credit}
      data-credit="collapsed"
      className={cn(
        'absolute bottom-[calc(var(--credit-bottom)+var(--map-footer-lift,0px))] left-[calc(var(--credit-left)+var(--map-footer-shift,0px))] z-2 transition-[opacity,visibility,bottom,left] in-data-sheet-dragging:transition-none',
        mapFade,
      )}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={CREDIT_WORDS.button}
            className={cn(
              'flex size-12 items-center justify-center gap-0.5 text-small font-medium',
              haloHtmlText,
              focusRing,
            )}
          >
            {props.collapsed ? <span aria-hidden>{CREDIT_WORDS.mark}</span> : null}
            <Info aria-hidden className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="grid gap-1 text-small">
          <p className="m-0 font-semibold">{CREDIT_WORDS.title}</p>
          <ul className="m-0 grid list-none gap-1 p-0 text-muted-foreground">
            {creditWords(props.credits, 'full').map((words) => (
              <li key={words}>{words}</li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
