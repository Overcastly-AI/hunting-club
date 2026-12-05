import { parseLayerChoices, type LayerChoices } from '@huntclub/shared';

import type { SqlDatabase } from './types';

/**
 * The hunter's map layer choices, as the Map tab last left them (one row, JSON), read back
 * through the shared parser: a missing or damaged row gives the catalog's defaults.
 */
export async function loadLayerChoices(db: SqlDatabase): Promise<LayerChoices> {
  const row = await db.getFirstAsync<{ data: string }>(
    'SELECT data FROM map_layer_choices WHERE id = 1',
  );
  if (!row) return parseLayerChoices(null);
  try {
    return parseLayerChoices(JSON.parse(row.data));
  } catch {
    return parseLayerChoices(null);
  }
}

export async function saveLayerChoices(db: SqlDatabase, choices: LayerChoices): Promise<void> {
  await db.runAsync(
    `INSERT INTO map_layer_choices (id, data) VALUES (1, ?)
     ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
    JSON.stringify(choices),
  );
}
