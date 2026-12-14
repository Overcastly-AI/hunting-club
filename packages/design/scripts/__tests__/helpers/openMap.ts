// Shared fixtures for the open map tests: the top inset and the footer line's row.
import { FOOTER_ROW, mapChrome } from '../../../src/mapChrome';

export const top = mapChrome.inset + mapChrome.pill.height;

export const row = FOOTER_ROW;
