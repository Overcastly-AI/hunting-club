import { dawnCast, sceneCss } from './dawnCast';
import { sceneSvg } from './dawnLayers';

export { DAWN_CLASS, DAWN_PAUSED_CLASS } from './dawnControl';
export * from './dawnPaints';

/**
 * The dawn scene: a layered, slowly moving illustration for the public home page hero and
 * the web sign-in page. Paper-cut silhouettes of a ridge, bare hardwoods, a doe, a buck,
 * wild turkeys and crows, with the sun coming up behind the ridge and fog drifting through.
 *
 * It is one inline SVG (dawnSceneSvg) and its CSS (dawnSceneCss): no video, no script, no network
 * request. The CSS is kept out of the SVG, with no style attributes either, so pages can serve it
 * from their hashed stylesheet under a Content-Security-Policy without 'unsafe-inline'.
 * - Every colour is a design token, some at a fixed opacity (DAWN_PAINTS lists them all).
 *   No gradients: light and fog are flat shapes.
 * - The animals are frame-by-frame silhouettes rendered from the Blender rigs in
 *   design/background (see dawnSprites.generated.ts); everything else is drawn here.
 * - `prefers-reduced-motion: reduce` shows a still picture (the doe with her head up).
 * - Adding DAWN_PAUSED_CLASS to the <svg> freezes it (the "Pause background" button).
 * - It is decorative: aria-hidden, not focusable.
 */

/** The scene's markup: an <svg class="dawn"> with no <style> and no style attributes. */
export function dawnSceneSvg(): string {
  return scene().svg;
}

/**
 * The scene's CSS: its animations, reduced motion and pause, the placement of the <svg> (it fills
 * its positioned parent) and of the pause button. Pages serve it from a hashed stylesheet.
 */
export function dawnSceneCss(): string {
  return scene().css;
}

let built: { svg: string; css: string } | undefined;

/** Both halves are drawn together (the animals' CSS comes with their markup), once. */
function scene(): { svg: string; css: string } {
  built ??= drawScene();
  return built;
}

function drawScene(): { svg: string; css: string } {
  const cast = dawnCast();
  return { svg: sceneSvg(cast), css: sceneCss(cast) };
}
