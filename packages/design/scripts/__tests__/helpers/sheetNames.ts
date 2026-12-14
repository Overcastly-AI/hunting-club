// Shared fixtures for the sheet name tests: a phone on its side (851 x 345) with the app's sheet
// at its peek, and what the sheet and the footer line's row cover.
import { FOOTER_ROW, sheetCovers, sheetLayout, sheetPeek } from '../../../src/mapChrome';

// An iPhone 15 on its side, the app's Map tab: 851 by 345, the side sheet at its peek.
export const map = { width: 851, height: 345 };

export const peek = sheetPeek('app', true);

export const covered = sheetCovers(sheetLayout(map, 'peek', 'app', true), map);

export const footerRow = FOOTER_ROW;
