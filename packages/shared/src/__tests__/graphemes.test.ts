import { graphemes } from '../graphemes';

const SAMPLES: [string, string[]][] = [
  ['plain letters', ['a', 'b', 'c']],
  ['a letter with a combining accent', ['é', 'x']],
  ['an emoji with a variation selector', ['❤️', '!']],
  ['a family emoji (zero-width joiners)', ['👨‍👩‍👧', 'a']],
  ['a skin tone', ['👍🏽', '👍']],
  ['two flags in a row', ['🇺🇸', '🇨🇦']],
  ['a lone flag half', ['🇺', 'a']],
  ['a tag sequence flag', ['🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'b']],
  ['an accented emoji-free sentence', ['O', 'a', 'k', ' ', 'R', 'i', 'd', 'g', 'é']],
  ['nothing', []],
];

const SEGMENTER = Intl.Segmenter;
const setSegmenter = (value: typeof Intl.Segmenter | undefined) =>
  Object.defineProperty(Intl, 'Segmenter', { value, configurable: true, writable: true });

describe.each([
  ['with Intl.Segmenter', SEGMENTER],
  ['without Intl.Segmenter (Hermes)', undefined],
])('graphemes %s', (_engine, segmenter) => {
  beforeEach(() => setSegmenter(segmenter));
  afterEach(() => setSegmenter(SEGMENTER));

  it.each(SAMPLES)('keeps %s whole', (_name, expected) => {
    expect(graphemes(expected.join(''))).toEqual(expected);
  });
});
