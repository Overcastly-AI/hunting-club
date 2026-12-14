// The app-port codec's decoder: what it refuses and what it reads.

import {
  APP_MESSAGE_SCHEMAS,
  FIELDS,
  APP_PROTOCOL_VERSION,
  AppMessageType,
  CheckInMode,
  HelpAnswer,
  appMessageKey,
  decodeAppMessage,
  encodeAppMessage,
  tryDecodeAppMessage,
} from '../codec/appPort';
import { seededRandom } from '../testing/seededRandom';

import { code, valid } from '../testing/appPortFixtures';

describe('app-port codec', () => {
  describe('decoder', () => {
    it('requires type-specific fields', () => {
      const header = valid.subarray(0, 12); // version, type, id, sender
      expect(code(Uint8Array.of(header[0]!, AppMessageType.CheckIn, ...header.subarray(2)))).toBe(
        'missing-field',
      );
      expect(code(Uint8Array.of(header[0]!, AppMessageType.Receipt, ...header.subarray(2)))).toBe(
        'missing-field',
      );
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.HarvestShare, ...header.subarray(2))),
      ).toBe('missing-field');
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.StandListVersion, ...header.subarray(2))),
      ).toBe('missing-field');
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.OverdueAlert, ...header.subarray(2))),
      ).toBe('missing-field');
      // An answer names the request (asker and id) and the answer; an end names the request.
      for (const type of [AppMessageType.HelpReply, AppMessageType.HelpEnded]) {
        expect(code(Uint8Array.of(header[0]!, type, ...header.subarray(2)))).toBe('missing-field');
      }
      const noAnswer = encodeAppMessage({
        type: AppMessageType.OverdueAlert,
        id: 1,
        sender: 2,
        subject: 3,
        checkInId: 4,
      });
      expect(
        code(Uint8Array.of(noAnswer[0]!, AppMessageType.HelpReply, ...noAnswer.subarray(2))),
      ).toBe('missing-field');
    });
  });
});

describe('app-port codec', () => {
  describe('decoder', () => {
    it('drops a HelpReply whose answer it cannot read: the answer is required', () => {
      const bytes = encodeAppMessage({
        type: AppMessageType.HelpReply,
        id: 1,
        sender: 2,
        subject: 3,
        ackedId: 4,
        answer: HelpAnswer.Coming,
      });
      const bad = Uint8Array.from(bytes);
      bad[bad.length - 1] = 7; // the answer is the last varint
      expect(code(bad)).toBe('missing-field');
    });

    it('skips unknown fields from newer app versions', () => {
      // field 30 varint (tag 0xf0 0x01) = 5, field 31 length-delimited "hi"
      const extra = Uint8Array.of(0xf0, 0x01, 0x05, 0xfa, 0x01, 0x02, 0x68, 0x69);
      expect(decodeAppMessage(Uint8Array.of(...valid, ...extra))).toEqual(decodeAppMessage(valid));
    });

    it('rejects a known field with the wrong wire type', () => {
      // field 1 (id) as varint instead of fixed32
      expect(code(Uint8Array.of(1, AppMessageType.CheckOut, 0x08, 0x05))).toBe('malformed');
    });

    it('rejects truncated bodies', () => {
      for (let cut = 3; cut < valid.length; cut++) {
        expect(code(valid.subarray(0, cut))).not.toBe('ok');
      }
    });

    it('drops a CheckIn whose mode it cannot read: the mode is required', () => {
      const bytes = encodeAppMessage({
        type: AppMessageType.CheckIn,
        id: 1,
        sender: 2,
        mode: CheckInMode.Stand,
      });
      const patched = bytes.slice();
      patched[patched.length - 1] = 77; // mode value
      expect(code(patched)).toBe('missing-field');
    });
  });
});

describe('app-port codec', () => {
  describe('decoder', () => {
    it('never throws from tryDecodeAppMessage on random bytes', () => {
      const random = seededRandom(1234);
      for (let i = 0; i < 2000; i++) {
        const len = random(1)[0]! % 64;
        const bytes = random(len);
        if (len > 0 && i % 2 === 0) bytes[0] = APP_PROTOCOL_VERSION;
        if (len > 1 && i % 2 === 0) bytes[1] = (bytes[1]! % 7) + 1;
        expect(() => tryDecodeAppMessage(bytes)).not.toThrow();
      }
    });
  });

  it('schemas never use a field number twice within one message type', () => {
    for (const [type, schema] of Object.entries(APP_MESSAGE_SCHEMAS)) {
      const numbers = ['id', 'sender', 'time', ...schema.fields].flatMap((name) => {
        const spec = FIELDS[name as keyof typeof FIELDS];
        return spec.kind === 'latlon' ? [spec.latNo, spec.lonNo] : [spec.no];
      });
      expect({ type, numbers: new Set(numbers).size }).toEqual({ type, numbers: numbers.length });
      for (const req of schema.required) expect(schema.fields).toContain(req);
    }
  });

  it('de-duplication key is sender + message id', () => {
    expect(appMessageKey({ sender: 1, id: 2 })).toBe('1:2');
    expect(appMessageKey({ sender: 1, id: 2 })).not.toBe(appMessageKey({ sender: 2, id: 2 }));
  });
});
