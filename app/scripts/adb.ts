// The screenshot driver's adb calls (scripts/android-screenshots.ts). Node's *Sync child-process
// calls buffer stdout and fail with ENOBUFS past `maxBuffer` (1 MB by default), and one
// `screencap -p` PNG at 1170 px wide is more than that, so a capture streams straight to its file
// and text output (a `uiautomator dump`) gets a generous buffer.
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';

/** Room for any text adb returns here (a layout dump is tens of kB). */
export const ADB_MAX_BUFFER = 64 * 1024 * 1024;

/** Runs `command args` and writes its stdout to `file` as it comes, with no buffer limit. */
export function runToFile(command: string, args: readonly string[], file: string): void {
  const fd = openSync(file, 'w');
  try {
    const result = spawnSync(command, args, {
      stdio: ['ignore', fd, 'pipe'],
      encoding: 'utf8',
      maxBuffer: ADB_MAX_BUFFER,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      const exit = result.status ?? result.signal;
      throw new Error(`${command} ${args.join(' ')} exited with ${exit}: ${result.stderr.trim()}`);
    }
  } finally {
    closeSync(fd);
  }
}

/** An adb command's text output. */
export const adb = (...args: string[]) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: ADB_MAX_BUFFER });

/** Saves the screen as a PNG (`adb exec-out screencap -p`), streamed to `file`. */
export const screencap = (file: string) => runToFile('adb', ['exec-out', 'screencap', '-p'], file);
