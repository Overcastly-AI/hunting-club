/** Stands in for the browser's clipboard (CopyButton); undefined takes it away. */
export const fakeClipboard = (writeText?: (text: string) => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  });
