/**
 * A PNG's width and height in pixels, from its IHDR chunk (the first chunk, right after the
 * 8-byte signature). Read by the icon and Open Graph tests and the app's screenshot driver. Kept
 * apart from ./png so reading a size never loads the resvg renderer.
 */
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface PngSize {
  width: number;
  height: number;
}

export function pngSize(png: Uint8Array): PngSize {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const isPng =
    png.byteLength >= 24 &&
    SIGNATURE.every((byte, i) => png[i] === byte) &&
    String.fromCharCode(...png.subarray(12, 16)) === 'IHDR';
  if (!isPng) throw new Error(`Not a PNG (${png.byteLength} bytes)`);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
