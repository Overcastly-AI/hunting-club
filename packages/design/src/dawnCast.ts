// The dawn scene's animals (dawnScene.ts): the doe, the buck, the turkeys feeding and walking and
// the crows, each placed and animated, and the scene's CSS. Internal to the design package.
import {
  DAWN_ART_CLASS,
  DAWN_CLASS,
  DAWN_PAUSE_BUTTON_CLASS,
  DAWN_PAUSED_CLASS,
} from './dawnControl';
import type { DawnSprite } from './dawnSprites.generated';
import { DAWN_PAINTS, DAWN_VIEW } from './dawnPaints';
import {
  animal,
  BLEED,
  GROUND_Y,
  MID_Y,
  NEAR_SCALE,
  type Placement,
  sprite,
  SUN,
  WALK_SECONDS,
} from './dawnShapes';
import { n } from './svgDrawing';

/** A walking turkey: it crosses the ground, `delay` of the loop out of step, resting at `rest`. */
type Walker = Placement & { delay: number; rest: number };

/** A crow crossing the sky, `delay` s out of step, resting at (`rest`, `y`). */
interface Crow {
  id: string;
  scale: number;
  delay: number;
  y: number;
  rest: number;
}

/** Everything that moves in the scene: placed, with each one's markup and CSS (`animal`). */
export interface DawnCast {
  /** The doe, the buck and the feeding hens, in that order. */
  animals: Placement[];
  placed: { svg: string; css: string }[];
  walkers: { w: Walker; a: { svg: string; css: string } }[];
  crows: { c: Crow; a: { svg: string; css: string } }[];
  crow: DawnSprite;
}

/** The doe, the buck and the two hens feeding. */
function standingAnimals(): Placement[] {
  const doe: Placement = {
    id: 'doe',
    sprite: sprite('doe'),
    x: 850,
    y: GROUND_Y + 3,
    scale: NEAR_SCALE,
    faceLeft: true,
    still: 5.9,
    paint: DAWN_PAINTS.foreground,
  };
  const buck: Placement = {
    id: 'buck',
    sprite: sprite('buck'),
    x: 540,
    y: MID_Y + 4,
    scale: 0.4,
    still: 0,
    paint: DAWN_PAINTS.nearGround,
  };
  const feeders: Placement[] = [
    {
      id: 'hen-a',
      sprite: sprite('turkeyFeed'),
      x: 610,
      y: GROUND_Y + 14,
      scale: 0.6,
      still: 4.4,
      paint: DAWN_PAINTS.foreground,
    },
    {
      id: 'hen-b',
      sprite: sprite('turkeyFeed'),
      x: 1130,
      y: GROUND_Y + 10,
      scale: 0.56,
      faceLeft: true,
      offset: 3.4,
      still: 1.72,
      paint: DAWN_PAINTS.foreground,
    },
  ];
  return [doe, buck, ...feeders];
}

const WALK_SCALE = 0.6;

/** The two jakes walking across the near ground. */
const walkingTurkeys = (walk: DawnSprite): Walker[] => [
  {
    id: 'jake-a',
    sprite: walk,
    x: 0,
    y: GROUND_Y + 22,
    scale: WALK_SCALE,
    still: 0.17,
    paint: DAWN_PAINTS.foreground,
    delay: 0.2,
    rest: 440,
  },
  {
    id: 'jake-b',
    sprite: walk,
    x: 0,
    y: GROUND_Y + 18,
    scale: WALK_SCALE * 0.94,
    offset: 0.4,
    still: 0.67,
    paint: DAWN_PAINTS.foreground,
    delay: 0.56,
    rest: 1010,
  },
];

const CROWS: Crow[] = [
  { id: 'crow-a', scale: 0.11, delay: 9, y: 330, rest: 1180 },
  { id: 'crow-b', scale: 0.09, delay: 10.6, y: 300, rest: 1245 },
  { id: 'crow-c', scale: 0.1, delay: 31, y: 390, rest: 1330 },
];

export function dawnCast(): DawnCast {
  const animals = standingAnimals();
  const crow = sprite('crow');
  return {
    animals,
    placed: animals.map(animal),
    walkers: walkingTurkeys(sprite('turkeyWalk')).map((w) => ({ w, a: animal(w) })),
    crows: CROWS.map((c, i) => ({
      c,
      a: animal({
        id: c.id,
        sprite: crow,
        x: 0,
        y: 0,
        scale: c.scale,
        faceLeft: true,
        offset: i * 0.17,
        still: (1 + i) / 12,
        paint: DAWN_PAINTS.foreground,
      }),
    })),
    crow,
  };
}

/** Where a walker starts, off the left edge. */
const START_X = -260;

/** A walker's ground speed must equal its stride at its own scale, or its feet would slide. */
const walkDistance = (walk: DawnSprite, scale: number) =>
  (walk.stride ?? 0) * scale * (WALK_SECONDS / (walk.frames.length / walk.fps));

/** The scene's own placement and the pause button's, the layers' drift, the fog and the glow. */
function sceneFrameCss(): string[] {
  const { width } = DAWN_VIEW;
  return [
    // placement: the scene fills its positioned parent, anchored at the bottom (preserveAspectRatio)
    `.${DAWN_CLASS}{position:absolute;inset:0;width:100%;height:100%}.${DAWN_ART_CLASS}{display:contents}`,
    // the pause button sits at the bottom right, above the scene; with motion off there is nothing to pause
    `.${DAWN_PAUSE_BUTTON_CLASS}{position:absolute;right:var(--space-md);bottom:var(--space-md);z-index:1}`,
    `@media (prefers-reduced-motion:reduce){.${DAWN_PAUSE_BUTTON_CLASS}{display:none}}`,
    // slow sideways drift of each layer: nearer layers move further (parallax)
    ...[
      ['far', 5, 46],
      ['mid', 10, 46],
      ['near', 18, 46],
      ['front', 30, 46],
    ].map(
      ([name, px, s]) =>
        `.dawn-layer-${name}{animation:dawn-drift-${name} ${s}s ease-in-out infinite alternate}@keyframes dawn-drift-${name}{from{transform:translateX(${-(px as number)}px)}to{transform:translateX(${px}px)}}`,
    ),
    `.dawn-fog{animation:dawn-fog linear infinite}@keyframes dawn-fog{to{transform:translateX(${-(width + 2 * BLEED)}px)}}`,
    `.dawn-fog-a{animation-duration:210s}.dawn-fog-b{animation-duration:150s;animation-direction:reverse}.dawn-fog-c{animation-duration:110s}`,
    `.dawn-glow{transform-origin:${SUN.x}px ${SUN.y}px;animation:dawn-glow 14s ease-in-out infinite alternate}@keyframes dawn-glow{from{transform:scale(.97)}to{transform:scale(1.04)}}`,
  ];
}

/** The scene's CSS: its frame, every animal's steps, the walkers' and crows' crossings, pause. */
export function sceneCss(cast: DawnCast): string {
  const { width } = DAWN_VIEW;
  return [
    ...sceneFrameCss(),
    ...cast.placed.map((a) => a.css),
    ...cast.walkers.flatMap(({ w, a }) => [
      a.css,
      `.dawn-go-${w.id}{transform:translateX(${n(w.rest)}px);animation:dawn-go-${w.id} ${WALK_SECONDS}s linear ${n(-w.delay * WALK_SECONDS)}s infinite}` +
        `@keyframes dawn-go-${w.id}{from{transform:translateX(${START_X}px)}to{transform:translateX(${n(START_X + walkDistance(w.sprite, w.scale))}px)}}`,
    ]),
    ...cast.crows.flatMap(({ c, a }) => [
      a.css,
      `.dawn-go-${c.id}{transform:translate(${c.rest}px,${c.y}px);animation:dawn-go-${c.id} 52s linear ${-c.delay}s infinite}` +
        `@keyframes dawn-go-${c.id}{from{transform:translate(${width + 140}px,${c.y + 110}px)}to{transform:translate(-160px,${c.y - 190}px)}}`,
    ]),
    `.${DAWN_PAUSED_CLASS} *{animation-play-state:paused!important}`,
    `@media (prefers-reduced-motion:reduce){.${DAWN_CLASS} *{animation:none!important}}`,
  ].join('');
}
