import { svgToPng } from '../png';
import { pngSize } from '../pngSize';

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><rect width="30" height="20"/></svg>';

describe('pngSize', () => {
  it("reads a PNG's width and height", () => {
    expect(pngSize(svgToPng(svg))).toEqual({ width: 30, height: 20 });
    expect(pngSize(svgToPng(svg, { width: 90 }))).toEqual({ width: 90, height: 60 });
  });

  it('throws on anything that is not a PNG', () => {
    expect(() => pngSize(new Uint8Array())).toThrow('Not a PNG (0 bytes)');
    expect(() => pngSize(new TextEncoder().encode('ERROR: screencap failed, no display'))).toThrow(
      /Not a PNG/,
    );
  });
});
