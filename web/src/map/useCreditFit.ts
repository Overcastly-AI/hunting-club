import { footerLineWidth } from '@huntclub/design';
import { estimateCreditWidth, fitCredit, type CreditId } from '@huntclub/shared';
import { useLayoutEffect, useRef, useState } from 'react';
import { FOOTER_GAP } from './footerGeometry';

/**
 * The footer's credit fitted to the room right of the scale on the footer line (`footerLineWidth`:
 * the map's width, less a side sheet it sits beside, `shift`) (mapCredit.ts `fitCredit`: whole,
 * short, else "©" and the info button, always one line), measured with the footer's own text
 * before paint each time the credit, the scale's length, the map's width or the shift changes; where nothing
 * can be measured (no layout) by the shared estimate, which errs wide.
 */
export function useCreditFit(
  credits: readonly CreditId[],
  scaleLabel: string | null,
  x: number,
  width: number,
  shift: number,
) {
  const measureRef = useRef<SVGTextElement>(null);
  /** Where nothing can be measured: the shared estimate, which errs wide. */
  const estimate = estimateCreditWidth;
  const fitFor = (measure: (text: string) => number) => {
    const labelWidth = scaleLabel === null ? 0 : measure(scaleLabel);
    const left = x + (scaleLabel === null ? 0 : labelWidth + FOOTER_GAP.credit);
    const fit = fitCredit(credits, footerLineWidth(width, shift) - left, measure);
    // The info button after a short credit's last line, or in place of a collapsed one.
    const last = fit.lines[fit.lines.length - 1];
    return { left, labelWidth, fit, infoLeft: last === undefined ? left : left + measure(last) };
  };
  const key = `${width} ${shift} ${x} ${scaleLabel} ${credits.join()}`;
  const [measured, setMeasured] = useState<({ key: string } & ReturnType<typeof fitFor>) | null>(
    null,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every render on purpose (the probe can mount late); the key check ends the loop
  useLayoutEffect(() => {
    const probe = measureRef.current;
    if (measured?.key === key || !probe || typeof probe.getComputedTextLength !== 'function')
      return;
    const measure = (text: string) => {
      probe.textContent = text;
      return probe.getComputedTextLength();
    };
    setMeasured({ key, ...fitFor(measure) });
  });
  return { measureRef, ...(measured?.key === key ? measured : fitFor(estimate)) };
}
