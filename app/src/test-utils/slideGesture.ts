import { act, fireEvent, screen } from '@testing-library/react-native';

/** The draggable thumb of the (only) slide-to-confirm on screen. */
type Thumb = ReturnType<typeof screen.getByTestId>;

export const slideThumb = () => screen.getByTestId('slide-thumb', { includeHiddenElements: true });

/** Gives the track of the slide named `name` a width, as a phone's layout pass would. */
export async function layoutSlide(name: string | RegExp, width = 360) {
  await fireEvent(screen.getByRole('button', { name }), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 48 } },
  });
}

type Point = { x: number; y: number; t: number };

/**
 * One finger's touch event as React Native's responder system delivers it: the event plus the
 * touch history PanResponder reads its dx and dy from.
 */
function touchEvent(start: Point, previous: Point, current: Point, active: boolean) {
  const touch = { pageX: current.x, pageY: current.y, locationX: current.x, locationY: current.y };
  return {
    nativeEvent: { ...touch, identifier: 0, timestamp: current.t, touches: active ? [touch] : [] },
    touchHistory: {
      numberActiveTouches: active ? 1 : 0,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: current.t,
      touchBank: [
        {
          touchActive: active,
          startPageX: start.x,
          startPageY: start.y,
          startTimeStamp: start.t,
          previousPageX: previous.x,
          previousPageY: previous.y,
          previousTimeStamp: previous.t,
          currentPageX: current.x,
          currentPageY: current.y,
          currentTimeStamp: current.t,
        },
      ],
    },
  };
}

type ResponderEvent = 'responderGrant' | 'responderMove' | 'responderRelease';
const HANDLERS = {
  responderGrant: 'onResponderGrant',
  responderMove: 'onResponderMove',
  responderRelease: 'onResponderRelease',
} as const;

/**
 * Delivers one responder event. A map handle (useMapDrag) only claims a finger once it moves, so
 * fireEvent (which asks onStartShouldSetResponder first) refuses it: `direct` hands the event to
 * the handle's own handler, as the responder system does once the handle has claimed the move.
 */
function deliver(el: Thumb, name: ResponderEvent, event: unknown, direct: boolean) {
  if (!direct) return fireEvent(el, name, event);
  return act(() => (el.props[HANDLERS[name]] as (e: unknown) => void)(event));
}

let askedAt = 1;
/**
 * Whether a map handle (useMapDrag) takes a finger that pressed on it and moved (dx, dy): the
 * questions the responder system asks it, on the press and then on the move, before a drag.
 */
export function claimsMove(el: Thumb, dx: number, dy = 0): boolean {
  // A new time for each ask: PanResponder answers a move it has already seen with no.
  const start: Point = { x: 40, y: 24, t: ++askedAt };
  const moved = { x: start.x + dx, y: start.y + dy, t: ++askedAt };
  const ask = (name: string, event: unknown) => (el.props[name] as (e: unknown) => boolean)(event);
  ask('onStartShouldSetResponderCapture', touchEvent(start, start, start, true));
  return ask('onMoveShouldSetResponderCapture', touchEvent(start, start, moved, true));
}

/** Where the finger is during a drag (so a test can lift it later). */
const fingers = new WeakMap<Thumb, { start: Point; at: Point; direct: boolean }>();

/**
 * Drags `thumb` by (dx, dy) in a few moves, then lifts the finger (unless `release` is false:
 * lift it later with releaseSlide): the responder events a real drag on the thumb produces.
 * Returns whether the thumb kept the gesture when something else (a parent ScrollView, a sheet)
 * asked to take it over midway.
 */
export async function dragSlide(
  thumb: Thumb,
  dx: number,
  {
    dy = 0,
    steps = 4,
    release = true,
    direct = false,
  }: { dy?: number; steps?: number; release?: boolean; direct?: boolean } = {},
): Promise<{ keptWhenAsked: boolean }> {
  const start: Point = { x: 40, y: 24, t: 1 };
  await deliver(thumb, 'responderGrant', touchEvent(start, start, start, true), direct);
  let previous = start;
  let keptWhenAsked = true;
  for (let i = 1; i <= steps; i++) {
    const current = { x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps, t: 1 + i };
    await deliver(thumb, 'responderMove', touchEvent(start, previous, current, true), direct);
    if (i === Math.ceil(steps / 2)) {
      keptWhenAsked = thumb.props.onResponderTerminationRequest?.() === false;
    }
    previous = current;
  }
  fingers.set(thumb, { start, at: previous, direct });
  if (release) await releaseSlide(thumb);
  return { keptWhenAsked };
}

/** Lifts the finger from a drag that dragSlide left down. */
export async function releaseSlide(thumb: Thumb) {
  const finger = fingers.get(thumb);
  if (!finger) throw new Error('No drag in progress on this thumb');
  fingers.delete(thumb);
  await deliver(
    thumb,
    'responderRelease',
    touchEvent(finger.start, finger.at, finger.at, false),
    finger.direct,
  );
}

/** Every slide control on the screen, by its spoken name. */
export const slideNames = () =>
  screen
    .queryAllByRole('button', { name: /^Slide to / })
    .map((node) => node.props.accessibilityLabel as string);

/** Completes the slide named `name` (the screen reader's activate action). */
export const activateSlide = (name: string) =>
  fireEvent(screen.getByRole('button', { name }), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });
