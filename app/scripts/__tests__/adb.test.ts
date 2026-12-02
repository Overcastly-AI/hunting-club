import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runToFile } from '../adb';

/** Runs a Node one-liner through runToFile into a fresh file. */
const nodeToFile = (dir: string, code: string) => {
  const file = join(dir, 'out.bin');
  runToFile(process.execPath, ['-e', code], file);
  return file;
};

describe('runToFile', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hc-adb-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes output past the 1 MB default buffer (a screencap PNG) to the file', () => {
    const size = 3 * 1024 * 1024;
    const file = nodeToFile(dir, `process.stdout.write(Buffer.alloc(${size}, 7))`);
    expect(statSync(file).size).toBe(size);
    expect(readFileSync(file).every((byte) => byte === 7)).toBe(true);
  });

  it('throws with the exit code and stderr when the command fails', () => {
    expect(() => nodeToFile(dir, "console.error('device offline'); process.exit(3)")).toThrow(
      /exited with 3: device offline/,
    );
  });

  it('throws when the command cannot start', () => {
    expect(() => runToFile(join(dir, 'no-such-adb'), [], join(dir, 'out.bin'))).toThrow(/ENOENT/);
  });
});
