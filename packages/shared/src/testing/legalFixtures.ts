// Set-up shared by the legal document tests. Not for production code.

import type { LegalDoc } from '../copy/legal';

export const text = (doc: LegalDoc) =>
  [doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join('\n');

export const section = (doc: LegalDoc, heading: string) =>
  doc.sections.find((s) => s.heading === heading)!.paragraphs.join('\n');
