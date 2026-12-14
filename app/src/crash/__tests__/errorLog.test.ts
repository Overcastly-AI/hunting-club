import { APP_NAME } from '@huntclub/shared/app';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import {
  clearErrorLog,
  ERROR_LOG_CAPS,
  formatErrorLog,
  MAX_ERROR_LOG_ENTRIES,
  readErrorLog,
  recordError,
} from '../errorLog';
import { installErrorLog, resetErrorLogHandlerForTests } from '../globalHandler';
import { FILTERED } from '../scrub';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

beforeEach(() => memoryDocuments.reset());

describe('error log', () => {
  it('is empty at first, and when the file is unreadable', () => {
    expect(readErrorLog()).toEqual([]);
    memoryDocuments.files.set('diagnostics/error-log.json', '{not json');
    expect(readErrorLog()).toEqual([]);
  });

  it('records an error scrubbed, with its stacks', () => {
    const error = new Error('bad key d4f1bb3a20290759f0bcffabcf4e6901 at 44.97781');
    recordError(error, { fatal: true, componentStack: '\n    in MapScreen', at: 1000 });
    const [entry] = readErrorLog();
    expect(entry).toMatchObject({ at: 1000, fatal: true, name: 'Error' });
    expect(entry?.message).toBe(`bad key ${FILTERED} at [coord]`);
    expect(entry?.componentStack).toBe('in MapScreen');
    expect(entry?.stack).not.toContain('d4f1bb3a');
  });

  it('keeps the component stack however long the JavaScript stack is', () => {
    const error = new Error('m'.repeat(5000));
    error.stack = Array.from(
      { length: 200 },
      (_, i) => `    at frame${i} (/a/very/long/path/${'x'.repeat(200)}/file.js:1:1)`,
    ).join('\n');
    const components = Array.from({ length: 200 }, (_, i) => `    in Screen${i}`).join('\n');
    recordError(error, { fatal: false, componentStack: `\n${components}`, at: 1 });
    const [entry] = readErrorLog();
    expect(entry?.message.length).toBeLessThanOrEqual(ERROR_LOG_CAPS.message + 1);
    expect(entry?.stack?.length).toBeLessThanOrEqual(ERROR_LOG_CAPS.stack + 1);
    expect(entry?.componentStack).toMatch(/^in Screen0\n {4}in Screen1/);
    expect(formatErrorLog(readErrorLog(), { version: '0.1.0', build: '4' })).toContain(
      'in Screen0',
    );
  });

  it('records thrown values that are not errors', () => {
    recordError('plain string', { fatal: false, at: 1 });
    expect(readErrorLog()[0]).toMatchObject({ name: 'string', message: 'plain string' });
  });

  it('keeps only the newest entries', () => {
    for (let i = 0; i < MAX_ERROR_LOG_ENTRIES + 5; i += 1) {
      recordError(new Error(`e${i}`), { fatal: false, at: i });
    }
    const entries = readErrorLog();
    expect(entries).toHaveLength(MAX_ERROR_LOG_ENTRIES);
    expect(entries[0]?.message).toBe('e5');
  });
});

describe('error log', () => {
  it('clears', () => {
    recordError(new Error('x'), { fatal: false });
    clearErrorLog();
    expect(readErrorLog()).toEqual([]);
  });

  it('formats newest first, under the version and build', () => {
    recordError(new Error('first'), { fatal: false, at: 0 });
    recordError(new Error('second'), { fatal: true, at: 60_000 });
    const text = formatErrorLog(readErrorLog(), { version: '0.1.0', build: '4' });
    expect(text.split('\n')[0]).toBe(`${APP_NAME} 0.1.0 (4)`);
    expect(text.indexOf('second')).toBeLessThan(text.indexOf('first'));
    expect(text).toContain('1970-01-01T00:01:00.000Z FATAL');
  });
});

describe('installErrorLog', () => {
  const original = ErrorUtils.getGlobalHandler();
  afterEach(() => {
    ErrorUtils.setGlobalHandler(original);
    resetErrorLogHandlerForTests();
  });

  it('logs a fatal error first, then hands it on unchanged', () => {
    const order: string[] = [];
    const previous = jest.fn(() => order.push(`handler saw ${readErrorLog().length}`));
    ErrorUtils.setGlobalHandler(previous);
    installErrorLog();
    installErrorLog();

    const error = new Error('boom');
    ErrorUtils.getGlobalHandler()(error, true);

    expect(previous).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledWith(error, true);
    expect(order).toEqual(['handler saw 1']);
    expect(readErrorLog()[0]).toMatchObject({ fatal: true, message: 'boom' });
  });
});
