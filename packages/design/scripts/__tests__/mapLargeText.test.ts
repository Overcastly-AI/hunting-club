// Names at large text (200%): wrapped word by word, each label's box as tall as its lines.
import { LABEL_HEIGHT, labelBlockHeight, mapLabelText, wrappedLines } from '../../src/mapChrome';
import { maxWidth, text } from './helpers/mapChrome';

const room = maxWidth - 2 * text.halo;

const LONG = 'East Ridge Box Blind by the Creek Bottom';

describe('names at large text (200%: the app follows the system text size)', () => {
  it('is one line at 100%, and wraps word by word within the 140 px at 200%', () => {
    for (const name of ['Creek', 'Big Oak Ladder', LONG]) {
      expect(mapLabelText(name).lines).toBe(1);
      expect(mapLabelText(name).height).toBe(LABEL_HEIGHT);
    }
    expect(mapLabelText('Creek', 0, 2).lines).toBe(1);
    // "Big Oak Ladder" is about 204 px at 26 px: "Big Oak" over "Ladder".
    expect(mapLabelText('Big Oak Ladder', 0, 2).lines).toBe(2);
    const long = mapLabelText(LONG, 0, 2);
    expect(long.lines).toBeGreaterThanOrEqual(2);
    expect(long.width).toBeLessThanOrEqual(maxWidth);
    expect(long.height).toBe(labelBlockHeight(long.lines, 2));
    expect(labelBlockHeight(2, 2)).toBeGreaterThan(2 * LABEL_HEIGHT);
  });

  it('breaks a word wider than a whole line, and counts the words after it', () => {
    expect(wrappedLines('', room)).toBe(1);
    expect(wrappedLines('Ridge', room, 2)).toBe(1);
    // One unbroken word about 2.5 lines wide at 200%, then a short one on its last line.
    const word = 'W'.repeat(Math.ceil((2.5 * room) / (text.size * 2 * 0.56)));
    expect(wrappedLines(word, room, 2)).toBe(3);
    expect(wrappedLines(`${word} 4`, room, 2)).toBe(3);
    expect(wrappedLines(`4 ${word}`, room, 2)).toBe(4);
  });
});
