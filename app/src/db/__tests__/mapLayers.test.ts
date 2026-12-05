import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  setOverlayOpacity,
  switchOverlay,
} from '@huntclub/shared';

import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { loadLayerChoices, saveLayerChoices } from '../mapLayers';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

const ready = async () => {
  const db = createTestDatabase();
  await migrate(db, migrations);
  return db;
};

describe('map layer choices on the phone', () => {
  it('start on the defaults, then come back as saved (a cold start, offline)', async () => {
    const db = await ready();
    expect(await loadLayerChoices(db)).toEqual(DEFAULT_LAYER_CHOICES);
    const chosen = setOverlayOpacity(
      switchOverlay(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'), 'hunters', false),
      'areas',
      'low',
    );
    await saveLayerChoices(db, chosen);
    await saveLayerChoices(db, switchOverlay(chosen, 'stands', true));
    expect(await loadLayerChoices(db)).toEqual(switchOverlay(chosen, 'stands', true));
  });

  it('fall back to the defaults when the row cannot be read', async () => {
    const db = await ready();
    await db.runAsync("INSERT INTO map_layer_choices (id, data) VALUES (1, 'not json')");
    expect(await loadLayerChoices(db)).toEqual(DEFAULT_LAYER_CHOICES);
  });
});
