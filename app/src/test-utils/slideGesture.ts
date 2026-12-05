import { fireEvent, screen } from '@testing-library/react-native';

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

/** Where the finger is during a drag (so a test can lift it later). */
const fingers = new WeakMap<Thumb, { start: Point; at: Point }>();

/**
 * Drags `thumb` by (dx, dy) in a few moves, then lifts the finger (unless `release` is false:
 * lift it later with releaseSlide): the responder events a real drag on the thumb produces.
 * Returns whether the thumb kept the gesture when something else (a parent ScrollView, a sheet)
 * asked to take it over midway.
 */
export async function dragSlide(
  thumb: Thumb,
  dx: number,
  { dy = 0, steps = 4, release = true }: { dy?: number; steps?: number; release?: boolean } = {},
): Promise<{ keptWhenAsked: boolean }> {
  const start: Point = { x: 40, y: 24, t: 1 };
  await fireEvent(thumb, 'responderGrant', touchEvent(start, start, start, true));
  let previous = start;
  let keptWhenAsked = true;
  for (let i = 1; i <= steps; i++) {
    const current = { x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps, t: 1 + i };
    await fireEvent(thumb, 'responderMove', touchEvent(start, previous, current, true));
    if (i === Math.ceil(steps / 2)) {
      keptWhenAsked = thumb.props.onResponderTerminationRequest?.() === false;
    }
    previous = current;
  }
  fingers.set(thumb, { start, at: previous });
  if (release) await releaseSlide(thumb);
  return { keptWhenAsked };
}

/** Lifts the finger from a drag that dragSlide left down. */
export async function releaseSlide(thumb: Thumb) {
  const finger = fingers.get(thumb);
  if (!finger) throw new Error('No drag in progress on this thumb');
  fingers.delete(thumb);
  await fireEvent(thumb, 'responderRelease', touchEvent(finger.start, finger.at, finger.at, false));
}
