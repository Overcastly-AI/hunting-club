import { STEADY_ATTRIBUTE } from '../components/shapes';

/**
 * Every box of a steady box (STEADY_ATTRIBUTE) with its classes, leaving out what the words and
 * values draw (a placeholder's bars, a Badge's or a Button's insides, a table's cells, icons).
 */
const frame = (box: Element, skip: string) =>
  [box, ...box.querySelectorAll('*')]
    .filter(
      (el) =>
        !el.closest(
          `[data-shape="words"], [data-shape="line"], [data-slot="badge"], [data-slot="button"], svg${skip ? `, ${skip}` : ''}`,
        ),
    )
    .map((el) => `${el.tagName.toLowerCase()} ${el.getAttribute('class') ?? ''}`);

/**
 * A page's (or its placeholder's) steady boxes by name, each as its frame: a placeholder that
 * matches its page box for box stands exactly where the page lands. `skip`: more to leave out.
 */
export const steadyFrames = (root: ParentNode, skip = '') =>
  Object.fromEntries(
    [...root.querySelectorAll(`[${STEADY_ATTRIBUTE}]`)].map((box) => [
      box.getAttribute(STEADY_ATTRIBUTE),
      frame(box, skip),
    ]),
  );
