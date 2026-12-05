/**
 * In-memory stand-in for src/storage/documents (the phone's documents folder), for tests:
 * `jest.mock('…/storage/documents', () => jest.requireActual('…/test-utils/memoryDocuments').memoryDocumentsModule)`.
 */
const files = new Map<string, string>();
const path = (folder: string, name: string) => `${folder}/${name}`;

export const memoryDocuments = {
  files,
  reset: () => files.clear(),
};

export const memoryDocumentsModule = {
  writeDocumentSync: (folder: string, name: string, contents: string) => {
    files.set(path(folder, name), contents);
  },
  readDocumentSync: (folder: string, name: string) => files.get(path(folder, name)) ?? null,
  writeDocument: async (folder: string, name: string, contents: string) => {
    files.set(path(folder, name), contents);
    return `file:///documents/${path(folder, name)}`;
  },
  readDocument: async (folder: string, name: string) => files.get(path(folder, name)) ?? null,
};
