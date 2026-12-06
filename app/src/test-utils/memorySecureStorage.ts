import type { SecureKey, SecureStorage } from '../storage/secure';

/** In-memory SecureStorage (the phone's keystore) for tests; `items` shows what was stored. */
export function memorySecureStorage(): SecureStorage & { items: Map<SecureKey, string> } {
  const items = new Map<SecureKey, string>();
  return {
    items,
    get: async (key) => items.get(key) ?? null,
    set: async (key, value) => void items.set(key, value),
    delete: async (key) => void items.delete(key),
  };
}
