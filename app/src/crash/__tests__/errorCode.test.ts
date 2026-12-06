import { CHAT_FRAME, errorAt, MAP_FRAME } from '../../test-utils/crashFixtures';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { errorCode, firstAppFrame } from '../errorCode';
import { errorCodeOf, formatErrorLog, readErrorLog, recordError } from '../errorLog';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

beforeEach(() => memoryDocuments.reset());

describe('errorCode', () => {
  it('is the name and a six-digit hash of the first app frame', () => {
    expect(errorCodeOf(errorAt(MAP_FRAME))).toMatch(/^TypeError-[0-9A-F]{6}$/);
    expect(firstAppFrame(errorAt(MAP_FRAME).stack)).toBe(`at ${MAP_FRAME}`);
  });

  it('is stable for the same error, whatever its message or when it happened', () => {
    const code = errorCodeOf(errorAt(MAP_FRAME));
    expect(errorCodeOf(errorAt(MAP_FRAME, { message: 'other text 45.00001' }))).toBe(code);
    // Pinned: the owner reads it to us, so it must not drift between releases of this code.
    expect(code).toBe('TypeError-81529E');
  });

  it('differs by place and by name', () => {
    const code = errorCodeOf(errorAt(MAP_FRAME));
    expect(errorCodeOf(errorAt(CHAT_FRAME))).not.toBe(code);
    expect(errorCodeOf(errorAt(MAP_FRAME, { name: 'RangeError' }))).toMatch(/^RangeError-/);
  });

  it('skips native and dependency frames, and is the name alone with no app frame', () => {
    const stack = ['Error: x', '    at apply (native)', '    at f (/a/node_modules/b.js:1:2)'];
    expect(firstAppFrame(stack.join('\n'))).toBeUndefined();
    expect(errorCode({ name: 'Error', stack: stack.join('\n') })).toBe('Error');
    expect(errorCode({ name: 'Error' })).toBe('Error');
    expect(firstAppFrame('MapScreen@main.jsbundle:1:5')).toBe('MapScreen@main.jsbundle:1:5');
  });

  it('carries nothing from the message, and keeps only word characters of the name', () => {
    const error = errorAt(MAP_FRAME, { name: 'Bad key d4f1bb3a 44.97781', message: 'Ann at camp' });
    const code = errorCodeOf(error);
    expect(code).toMatch(/^Badkeyd4f1bb3a4497781-[0-9A-F]{6}$/);
    expect(errorCodeOf('plain string')).toBe('string');
  });

  it('is in the shared log beside its entry', () => {
    const error = errorAt(MAP_FRAME);
    recordError(error, { fatal: true, at: 0 });
    expect(formatErrorLog(readErrorLog(), { version: '0.1.0', build: '4' })).toContain(
      `FATAL ${errorCodeOf(error)}`,
    );
  });
});
