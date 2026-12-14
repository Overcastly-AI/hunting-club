// App-port messages shared by the codec tests: every type at its worst case, and helpers.
// Not for production code.

import {
  AppCodecError,
  AppMessageType,
  decodeAppMessage,
  encodeAppMessage,
} from '../codec/appPort';

export const MAX_U32 = 0xffffffff;

// Worst-case header values: biggest varint timestamp, all-ones ids.
export const base = { id: MAX_U32, sender: MAX_U32, time: MAX_U32 };

export const pin = { lat: -89.9999999, lon: -179.9999999 };

export const valid = encodeAppMessage({
  type: AppMessageType.Receipt,
  id: 5,
  sender: 6,
  ackedId: 7,
});

export const code = (bytes: Uint8Array) => {
  try {
    decodeAppMessage(bytes);
    return 'ok';
  } catch (e) {
    return (e as AppCodecError).code;
  }
};
