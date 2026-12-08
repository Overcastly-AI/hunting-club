import axe from 'axe-core';

/**
 * A 2D canvas for axe while it runs. axe reads a control's visible text (label-content-name-
 * mismatch, WCAG 2.5.3) through a canvas check for icon-font ligatures; jsdom has no canvas, so
 * without one that rule errors and never reports. This one draws every glyph as ink of one width
 * each, so no text reads as a ligature: plain text is what the web's fonts (Archivo) draw.
 */
function withTextCanvas<T>(run: () => Promise<T>): Promise<T> {
  const proto = HTMLCanvasElement.prototype;
  const real = Object.getOwnPropertyDescriptor(proto, 'getContext')!;
  proto.getContext = function getContext(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null;
    const canvas = this;
    return {
      canvas,
      font: '',
      textAlign: 'left',
      textBaseline: 'top',
      measureText: (text: string) => ({ width: text.length * 10 }),
      fillText: () => {},
      clearRect: () => {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(4, Math.ceil(w) * Math.ceil(h) * 4)).fill(255),
      }),
    } as unknown as CanvasRenderingContext2D;
  } as typeof proto.getContext;
  return run().finally(() => Object.defineProperty(proto, 'getContext', real));
}

/**
 * axe-core violations inside `node`, as "rule: targets" lines. Colour contrast needs layout
 * (jsdom has none): the token contrast test in packages/design and the kit page run in a
 * browser cover it. `region` is off because a component is checked outside a page.
 */
export async function axeViolations(node: Element): Promise<string[]> {
  const result = await withTextCanvas(() =>
    axe.run(node, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    }),
  );
  return result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}
