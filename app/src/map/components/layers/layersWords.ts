/** The Layers sheet's words and the lines it builds for what is saved on the phone. */
import { joinMeta, mapPackMeta } from '@huntclub/design';
import { APP_LABELS, formatShortDate, pluralize } from '@huntclub/shared';

import { CLUB_MAP_TITLE, clubPackTitle, type LocalClubMapPack } from '../../../club/mapPacks';
import type { BadgeVariant } from '../../../ui';
import type { MapPack, MapPackStatus } from '../../mapPacks';
import { formatBytes } from '../../tiles';

/** The alert's title when Retry is refused (no room on the phone: its message says how much). */
export const RETRY_REFUSED = 'Could not retry the download';

export function packStatusText(pack: MapPack, percentage: number | undefined): string {
  if (pack.status === 'failed') return 'Download failed';
  if (pack.status === 'downloading') return `Downloading ${Math.floor(percentage ?? 0)}%`;
  return pack.sizeBytes ? `Ready offline, ${formatBytes(pack.sizeBytes)}` : 'Ready offline';
}

/** The badge tone beside a downloaded area's status (the word says it too). */
export const PACK_STATUS_TONE: Record<MapPackStatus, BadgeVariant> = {
  complete: 'success',
  downloading: 'info',
  failed: 'warning',
};

/** The club map row's second line, under its Club map title: "Downloaded Nov 26 · 48 MB". */
export const clubPackText = (pack: LocalClubMapPack): string =>
  mapPackMeta(
    `Downloaded ${formatShortDate(new Date(pack.downloadedAt))}`,
    formatBytes(pack.sizeBytes),
  );

/**
 * What is saved on this phone: the heading, then the club's map and each downloaded area. The
 * shared APP_LABELS word, as the web admin names it.
 */
export const SAVED_ON_THIS_PHONE = APP_LABELS.savedOnThisPhone;

/**
 * The Saved on this phone row's second line: the club's map (or how many club maps, one per
 * property), else how many zones, else none.
 */
export function savedSummary(
  packs: readonly MapPack[],
  clubPacks: readonly LocalClubMapPack[] = [],
): string {
  const [only] = clubPacks;
  if (only && clubPacks.length === 1) return joinMeta([clubPackTitle(only), clubPackText(only)]);
  if (clubPacks.length) return pluralize(clubPacks.length, CLUB_MAP_TITLE.toLowerCase());
  if (packs.length) return pluralize(packs.length, 'zone');
  return 'None yet';
}

/** The Back button's spoken name on the saved maps and Info pages. */
export const BACK_TO_LAYERS = 'Back to map layers';

/** The button that puts the catalog's defaults back. */
export const RESET_LAYERS = 'Reset to default';

/** A Recent chip's spoken name. */
export const recentLabel = (label: string) => `Recent: ${label}`;
