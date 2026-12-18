// SettingsTransaction on its own: the open transaction, the reboot after a commit, and settled().

import { REBOOT_SETTLE_MS } from '../meshClientTypes';
import { SettingsTransaction } from '../settingsTransaction';
import { testContext } from '../testing/collaboratorFixtures';
import { tick } from '../testing/fixtures';
import { fakeTimers } from '../testing/timers';

fakeTimers();

function setup(ready = true) {
  const context = testContext();
  const state = { ready };
  const resume = jest.fn();
  const txn = new SettingsTransaction({ ...context, isReady: () => state.ready, resume });
  let settledCount = 0;
  const waitSettled = () => void txn.settled().then(() => settledCount++);
  return { context, state, resume, txn, waitSettled, settled: () => settledCount };
}

describe('SettingsTransaction: settled()', () => {
  it('resolves at once when the client is ready and no commit is pending', async () => {
    const { waitSettled, settled } = setup();
    waitSettled();
    await tick();
    expect(settled()).toBe(1);
  });

  it('waits for the client to be ready (the next config dump)', async () => {
    const { state, txn, waitSettled, settled } = setup(false);
    waitSettled();
    await tick();
    expect(settled()).toBe(0);
    state.ready = true;
    txn.configDumped();
    await tick();
    expect(settled()).toBe(1);
  });

  it('lets every waiter go when the client closes, settled or not', async () => {
    const { txn, waitSettled, settled } = setup(false);
    waitSettled();
    waitSettled();
    txn.close();
    await tick();
    expect(settled()).toBe(2);
  });

  it('resolves at once after the client closed, even with a reboot pending', async () => {
    const { state, txn, waitSettled, settled } = setup();
    txn.writing({ txn: 1, edit: 'commit' });
    txn.close();
    state.ready = false;
    waitSettled();
    await tick();
    expect(settled()).toBe(1);
  });

  it('ends the open transaction when the client closes', () => {
    const { txn } = setup();
    txn.writing({ txn: 3, edit: 'begin' });
    txn.close();
    expect(txn.openTxn).toBeUndefined();
  });
});

describe('SettingsTransaction: begin and commit', () => {
  it('opens the transaction on its begin and ends it on its commit', () => {
    const { txn } = setup();
    txn.writing({ txn: 3, edit: 'begin' });
    expect(txn.openTxn).toBe(3);
    txn.writing({ txn: 3 });
    expect(txn.openTxn).toBe(3);
    txn.writing({ txn: 3, edit: 'commit' });
    expect(txn.openTxn).toBeUndefined();
    expect(txn.isRebootPending).toBe(true);
  });

  it('ends only the transaction named', () => {
    const { txn } = setup();
    txn.writing({ txn: 3, edit: 'begin' });
    txn.ended(2);
    expect(txn.openTxn).toBe(3);
    txn.ended(3);
    expect(txn.openTxn).toBeUndefined();
  });

  it('gives up on a reboot that never comes after REBOOT_SETTLE_MS, and resumes', async () => {
    const { context, resume, txn, waitSettled, settled } = setup();
    txn.writing({ txn: 1, edit: 'commit' });
    waitSettled();
    await tick(REBOOT_SETTLE_MS - 1);
    expect(settled()).toBe(0);
    await tick(1);
    expect(context.events).toEqual(['radio.noReboot']);
    expect(txn.isRebootPending).toBe(false);
    expect(settled()).toBe(1);
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('expects no reboot after a commit the radio never got', async () => {
    const { resume, txn, waitSettled, settled } = setup();
    txn.writing({ txn: 1, edit: 'commit' });
    waitSettled();
    txn.commitFailed();
    await tick(REBOOT_SETTLE_MS);
    expect(settled()).toBe(1);
    expect(resume).not.toHaveBeenCalled();
  });
});

describe('SettingsTransaction: the reboot', () => {
  it('waits through a config dump that comes before the link drops', async () => {
    const { txn, waitSettled, settled } = setup();
    txn.writing({ txn: 1, edit: 'commit' });
    waitSettled();
    txn.configDumped();
    await tick();
    expect(settled()).toBe(0);
    txn.linkLost();
    txn.configDumped();
    await tick();
    expect(settled()).toBe(1);
  });

  it('stops counting towards REBOOT_SETTLE_MS once the link drops', async () => {
    const { context, txn } = setup();
    txn.writing({ txn: 1, edit: 'commit' });
    txn.linkLost();
    await tick(REBOOT_SETTLE_MS);
    expect(context.events).toEqual([]);
    expect(txn.isRebootPending).toBe(true);
  });
});
