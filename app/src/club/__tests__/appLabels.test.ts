// The web admin names these app screens (shared APP_LABELS). The map's own labels live in
// app/src/map (another workstream): until they read APP_LABELS themselves, they must match it.
import { APP_LABELS } from '@huntclub/shared';
import { SAVED_ON_THIS_PHONE } from '../../map/components/LayersSheet';
import { CONTROL_LABELS } from '../../map/components/MapControls';

it('names Map layers and Saved on this phone as the web admin does', () => {
  expect(CONTROL_LABELS.layers).toBe(APP_LABELS.layers);
  expect(SAVED_ON_THIS_PHONE).toBe(APP_LABELS.savedOnThisPhone);
});
