import { Directory, File, Paths } from 'expo-file-system';

/**
 * Small files the app keeps in its documents folder (map styles, the cached
 * forecast, the error log). The one place the app writes and reads them, on iOS and Android.
 */
function documentFile(folder: string, name: string): File {
  return new File(new Directory(Paths.document, folder), name);
}

/** The file in documents/<folder>, creating the folder first. */
function writableDocumentFile(folder: string, name: string): File {
  new Directory(Paths.document, folder).create({ idempotent: true, intermediates: true });
  return documentFile(folder, name);
}

/** Writes `contents` to documents/<folder>/<name>, creating the folder; returns the file:// URI. */
export async function writeDocument(
  folder: string,
  name: string,
  contents: string,
): Promise<string> {
  const file = writableDocumentFile(folder, name);
  await file.write(contents);
  return file.uri;
}

/**
 * The same, finished before it returns: for a write that must land even if the app is about to
 * stop (the error log, written as a fatal error is reported).
 */
export function writeDocumentSync(folder: string, name: string, contents: string): void {
  writableDocumentFile(folder, name).writeSync(contents);
}

/** The file's text, or null if it doesn't exist or can't be read. */
export async function readDocument(folder: string, name: string): Promise<string | null> {
  try {
    const file = documentFile(folder, name);
    return file.exists ? await file.text() : null;
  } catch {
    return null;
  }
}

/** The file's text read at once (for settings needed before the first screen), or null. */
export function readDocumentSync(folder: string, name: string): string | null {
  try {
    const file = documentFile(folder, name);
    return file.exists ? file.textSync() : null;
  } catch {
    return null;
  }
}
