// The tile host's address (owner decision D4, 2026-12-06), apart from what it mirrors
// (tileHost.ts), so the tile services (maps.ts) can name our own files on it without a cycle.

import { WEB_DOMAINS } from './app';

/** The tile host's name for an environment's web domain: `tiles.<domain>`. */
export const tileHostName = (webDomain: string): string => `tiles.${webDomain}`;

/**
 * The one config value: the origin the style catalog reads its tiles from
 * (`MapStyleOptions.tileHost` null reads every mirrored tile straight from its upstream host
 * instead: the app's fallback).
 */
export const TILE_HOST: string = `https://${tileHostName(WEB_DOMAINS.dev)}`;

/** Our own files on the tile host (the tile bucket): the pre-built contours, under this prefix. */
export const CONTOURS_PREFIX = 'contours/';
