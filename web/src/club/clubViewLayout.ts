import { mapChrome } from '@huntclub/design';

/** Where a load problem sits over the map: across its top, under the pill, clear of the edges. */
export const mapProblemPlace = 'pointer-events-auto absolute inset-x-3 z-10 mx-auto max-w-column';

/** The bottom of the top pill, from the map's top edge, in px: what the plan fits under. */
export const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;
