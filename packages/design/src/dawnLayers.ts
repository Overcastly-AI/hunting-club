// The dawn scene's layers (dawnScene.ts): sky and sun, the far, middle and near ridges with their
// trees and animals, fog between them, and the framing trunks and grass. Internal to the design
// package.
import { colors } from './colors';
import { DAWN_CLASS } from './dawnControl';
import type { DawnCast } from './dawnCast';
import { DAWN_PAINTS, DAWN_VIEW } from './dawnPaints';
import {
  BLEED,
  FAR_RIDGE,
  FAR_Y,
  fill,
  fogBank,
  GROUND_Y,
  grove,
  MID_Y,
  ridge,
  SKY_CLIP,
  SUN,
  window_,
} from './dawnShapes';
import { n, random } from './svgDrawing';

type Trees = [x: number, height: number, girth: number][];

// The left half is kept sparse: that is where desktop text sits.
const MID_TREES: Trees = [
  [60, 470, 8],
  [300, 560, 10],
  [560, 430, 7],
  [742, 520, 9],
  [860, 400, 6],
  [1120, 540, 9],
  [1215, 410, 6],
  [1340, 580, 10],
  [1450, 450, 7],
  [1560, 520, 8],
];
const NEAR_TREES: Trees = [
  [185, 980, 22],
  [455, 800, 14],
  [1275, 860, 17],
  [1490, 1000, 24],
];
const FRONT_TREES: Trees = [
  [-22, 1500, 60],
  [1612, 1400, 50],
];

/** The foreground's grass: tufts of two to four blades along the ground line. */
function grassTufts(): string {
  const { width } = DAWN_VIEW;
  const rnd = random(77);
  let d = '';
  for (let x = -BLEED; x < width + BLEED; x += 16 + rnd() * 54) {
    const blades = 2 + Math.floor(rnd() * 3);
    for (let b = 0; b < blades; b++) {
      const h = 8 + rnd() * 24;
      const lean = (rnd() - 0.5) * 14;
      const foot = x + b * 3.5;
      d += `M${n(foot)} ${GROUND_Y + 30}q${n(lean * 0.2)} ${n(-h * 0.6)} ${n(lean)} ${n(-h)}q${n(-lean * 0.5 + 1.5)} ${n(h * 0.5)} ${n(-lean + 3)} ${n(h)}z`;
    }
  }
  return d;
}

/**
 * The far ridge, with the sun just cresting it: the light (flat rings, then the sun) is clipped
 * to the sky above the ridge and drifts with it, so the ridgeline always cuts across the sun.
 */
const farLayer = () =>
  `<g class="dawn-layer-far"><g clip-path="url(#${SKY_CLIP})">` +
  `<g class="dawn-glow">${[...SUN.rings]
    .reverse()
    .map((r) => `<circle cx="${SUN.x}" cy="${SUN.y}" r="${r}" ${fill(DAWN_PAINTS.glow)}/>`)
    .join('')}</g>` +
  `<circle cx="${SUN.x}" cy="${SUN.y}" r="${SUN.r}" ${fill(DAWN_PAINTS.sun)}/></g>` +
  `<path class="dawn-ridge-far" ${fill(DAWN_PAINTS.farRidge)} d="${ridge(...FAR_RIDGE)}"/></g>`;

/** The scene's markup: an <svg class="dawn"> with no <style> and no style attributes. */
export function sceneSvg(cast: DawnCast): string {
  const { width, height } = DAWN_VIEW;
  const { placed } = cast;
  return [
    `<svg class="${DAWN_CLASS}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">`,
    `<defs>${[...cast.animals, ...cast.walkers.map(({ w }) => w)].map((p) => window_(p.id, p.sprite)).join('')}${cast.crows.map(({ c }) => window_(c.id, cast.crow)).join('')}` +
      `<clipPath id="${SKY_CLIP}"><path d="${ridge(...FAR_RIDGE, 0)}"/></clipPath></defs>`,
    `<rect width="${width}" height="${height}" ${fill(DAWN_PAINTS.skyBase)}/><rect width="${width}" height="${height}" ${fill(DAWN_PAINTS.skyLight)}/>`,
    farLayer(),
    ...cast.crows.map(({ c, a }) => `<g class="dawn-go-${c.id}">${a.svg}</g>`),
    fogBank(5, FAR_Y + 34, 30, 'a'),
    // middle ridge with its trees and the buck
    `<g class="dawn-layer-mid" opacity="${DAWN_PAINTS.midRidge.opacity}"><path fill="${colors.surface}" d="${ridge(23, MID_Y, 18, 60)}"/>${grove(300, { token: 'surface', opacity: 1 }, MID_TREES, MID_Y, 3)}${placed[1]!.svg}</g>`,
    fogBank(9, MID_Y + 44, 38, 'b'),
    // near ground: big trees, the doe and the turkeys
    `<g class="dawn-layer-near"><path ${fill(DAWN_PAINTS.nearGround)} d="${ridge(37, GROUND_Y, 5, 90)}"/>${grove(700, DAWN_PAINTS.nearGround, NEAR_TREES, GROUND_Y, 4)}`,
    placed[0]!.svg,
    placed[2]!.svg,
    placed[3]!.svg,
    ...cast.walkers.map(({ w, a }) => `<g class="dawn-go-${w.id}">${a.svg}</g>`),
    `</g>`,
    fogBank(14, GROUND_Y + 40, 26, 'c'),
    // foreground: two trunks that frame the picture, and grass
    `<g class="dawn-layer-front">${grove(900, DAWN_PAINTS.foreground, FRONT_TREES, height, 1)}<path ${fill(DAWN_PAINTS.foreground)} d="${grassTufts()}"/><rect x="${-BLEED}" y="${GROUND_Y + 29}" width="${width + 2 * BLEED}" height="${height - GROUND_Y}" ${fill(DAWN_PAINTS.foreground)}/></g>`,
    `</svg>`,
  ].join('');
}
