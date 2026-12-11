// Board mode's way out (UAT 2026-12-11): Leave board needs a press and hold, so a bump on the
// wall tablet can't leave it; screen readers confirm with the activate gesture; Android's back
// button does nothing. When the club's plan runs out the board shows its locked state, with
// Leave board still there.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import { ClubEntitlementContext, type ClubEntitlement } from '../../club/entitlement';
import { HOLD_TO_CONFIRM_MS } from '../../components/confirm';
import { BoardScreen } from '../BoardScreen';
import { boardCopy } from '../copy';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

const NOW = Date.parse('2026-12-11T15:00:00Z');
const PLAN_ON: ClubEntitlement = {
  clubId: 'club-1',
  clubName: 'Pine Ridge',
  featuresUntil: NOW + 365 * 24 * 3_600_000,
};

async function showBoard(entitlement: ClubEntitlement | null = PLAN_ON) {
  const onLeave = jest.fn();
  await render(
    <ClubEntitlementContext.Provider value={entitlement}>
      <BoardScreen onLeave={onLeave} />
    </ClubEntitlementContext.Provider>,
  );
  return onLeave;
}

const leaveBoard = () => screen.getByRole('button', { name: boardCopy.leave });
const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => jest.useFakeTimers({ now: NOW }));
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Leave board', () => {
  it('leaves after a full hold, back to the Club tab', async () => {
    const onLeave = await showBoard();
    expect(screen.getByText('Pine Ridge')).toBeTruthy();
    await fireEvent(leaveBoard(), 'pressIn');
    await wait(HOLD_TO_CONFIRM_MS);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('ignores a tap and a hold let go early', async () => {
    const onLeave = await showBoard();
    await fireEvent.press(leaveBoard());
    await fireEvent(leaveBoard(), 'pressIn');
    await wait(HOLD_TO_CONFIRM_MS / 2);
    await fireEvent(leaveBoard(), 'pressOut');
    await wait(HOLD_TO_CONFIRM_MS * 2);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('shows the hold in progress, and says to keep holding', async () => {
    await showBoard();
    expect(screen.getByText('Press and hold')).toBeTruthy();
    await fireEvent(leaveBoard(), 'pressIn');
    expect(screen.getByText('Keep holding')).toBeTruthy();
    expect(screen.getByTestId('hold-progress')).toBeTruthy();
    await fireEvent(leaveBoard(), 'pressOut');
    expect(screen.getByText('Press and hold')).toBeTruthy();
  });

  it('leaves at once for a screen reader, by the activate gesture', async () => {
    const onLeave = await showBoard();
    await fireEvent(leaveBoard(), 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("keeps Android's back button from leaving the board", async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    const onLeave = await showBoard();
    // The back press handler, called as Android calls it: true means it was handled.
    const handler = add.mock.calls.find(([name]) => name === 'hardwareBackPress')?.[1] as
      (() => boolean) | undefined;
    expect(handler?.()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
  });
});

describe('Board when the club plan runs out', () => {
  it('turns to the locked state, not a crash, and can still be left', async () => {
    const onLeave = await showBoard({ ...PLAN_ON, featuresUntil: NOW + 5_000 });
    expect(screen.getByText('Pine Ridge')).toBeTruthy();
    // The board checks the plan again on its 15 s tick.
    await wait(20_000);
    expect(screen.getByText(boardCopy.lockedTitle)).toBeTruthy();
    expect(screen.queryByText('Pine Ridge')).toBeNull();
    await fireEvent(leaveBoard(), 'pressIn');
    await wait(HOLD_TO_CONFIRM_MS);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('shows the locked state with no plan at all', async () => {
    await showBoard(null);
    expect(screen.getByText(boardCopy.lockedTitle)).toBeTruthy();
    expect(leaveBoard()).toBeTruthy();
  });
});
