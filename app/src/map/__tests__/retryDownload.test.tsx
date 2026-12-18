// Saved on this phone: a download cut off (signal lost) offers Retry beside Delete; Retry picks it
// up where it stopped, and says so when the phone has no room for it.
import { fireEvent, render, screen } from '@testing-library/react-native';

import { NotEnoughSpaceError } from '../../storage/diskSpace';
import { answerAlerts, watchDialogs } from '../../test-utils/alerts';
import {
  layersSheetChoices,
  layersSheetSaving,
  mapPackFixture,
} from '../../test-utils/mapFixtures';
import { LayersSheet } from '../components/LayersSheet';
import { RETRY_REFUSED } from '../components/layers/layersWords';

const saved = (saving = layersSheetSaving()) =>
  render(
    <LayersSheet
      visible
      openSaved
      {...layersSheetChoices()}
      packs={[mapPackFixture('a', 'complete'), mapPackFixture('c', 'failed')]}
      progress={{}}
      saving={saving}
      onClose={jest.fn()}
    />,
  );

afterEach(() => jest.restoreAllMocks());

it('offers Retry as well as Delete on a failed download only', async () => {
  const saving = layersSheetSaving();
  await saved(saving);
  expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
  const retry = screen.getAllByRole('button', { name: 'Retry' });
  expect(retry).toHaveLength(1);
  await fireEvent.press(retry[0]!);
  expect(saving.onRetry).toHaveBeenCalledWith('c');
});

it('says why when Retry is refused for want of room', async () => {
  const alert = watchDialogs();
  const saving = layersSheetSaving();
  const refused = new NotEnoughSpaceError(5_000_000);
  saving.onRetry.mockRejectedValueOnce(refused);
  await saved(saving);
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  expect(alert).toHaveBeenCalledWith(RETRY_REFUSED, refused.message, expect.any(Array));
});

it.each([
  ['Delete', true],
  ['Keep', false],
])("asks before Delete, in the app's own dialog (%s)", async (answer, deletes) => {
  const dialogs = answerAlerts(answer);
  const saving = layersSheetSaving();
  await saved(saving);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Delete' })[0]!);
  expect(dialogs.mock.calls[0]![0]).toBe('Delete this area?');
  expect(dialogs.mock.calls[0]![2].map((b) => [b.text, b.role])).toEqual([
    ['Keep', 'cancel'],
    ['Delete', 'destructive'],
  ]);
  if (deletes) expect(saving.onDelete).toHaveBeenCalledWith('a');
  else expect(saving.onDelete).not.toHaveBeenCalled();
});
