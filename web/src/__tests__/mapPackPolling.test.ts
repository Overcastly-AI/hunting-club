// A map pack that builds updates itself (UI Director 2026-11-29): the polling schedule and its
// refresh on focus (usePolling), and the Map packs page showing a build Ready without a reload.
import { type MapPack } from '@huntclub/shared';
import { act, renderHook, screen } from '@testing-library/react';
import { POLL, pollDelay, usePollWhile, useRefreshOnFocus } from '../components/usePolling';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { buildButton, packList, startBuild } from '../testing/mapPacks';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('polling while a map pack builds', () => {
  it('backs off from the first delay, doubling, up to the cap', () => {
    expect(pollDelay(0)).toBe(POLL.firstMs);
    expect(pollDelay(1)).toBe(POLL.firstMs * 2);
    expect(pollDelay(2)).toBe(POLL.firstMs * 4);
    expect(pollDelay(50)).toBe(POLL.maxMs);
  });

  it('refreshes on that schedule only while active, and not while the tab is hidden', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    const { rerender } = renderHook(({ on }) => usePollWhile(on, refresh), {
      initialProps: { on: true },
    });
    vi.advanceTimersByTime(pollDelay(0) - 1);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(pollDelay(1));
    expect(refresh).toHaveBeenCalledTimes(2);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(pollDelay(2));
    expect(refresh).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
    rerender({ on: false });
    vi.advanceTimersByTime(POLL.maxMs * 4);
    expect(refresh).toHaveBeenCalledTimes(2);
    // Starting again starts the schedule over.
    rerender({ on: true });
    vi.advanceTimersByTime(pollDelay(0));
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

describe('polling with a new refresh, and on focus', () => {
  it('calls the latest refresh without starting its schedule or listeners over', () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ refresh }) => {
        usePollWhile(true, refresh);
        useRefreshOnFocus(refresh);
      },
      { initialProps: { refresh: first } },
    );
    vi.advanceTimersByTime(pollDelay(0));
    expect(first).toHaveBeenCalledTimes(1);
    // A new function each render (as callers pass) keeps the schedule where it was.
    rerender({ refresh: second });
    vi.advanceTimersByTime(pollDelay(1) - 1);
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(second).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(second).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('refreshes once when the tab comes back into focus', () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    renderHook(() => useRefreshOnFocus(refresh));
    // The browser sends both on return: one refresh.
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(POLL.focusGapMs);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe('map packs update themselves', () => {
  it('shows a build Ready without a reload, and keeps Build map pack off until it is done', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, '#/maps');
    const build = () => ({ disabled: buildButton().disabled });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await startBuild();
    // Off once the build starts, before the list shows the new pack: no second build.
    await vi.waitFor(() => expect(build().disabled).toBe(true));
    await screen.findByText('Being built');
    expect(build().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    // The cloud finishes the build; the next poll shows it.
    const pack = data.mapPacks.find((p) => p.status === 'building')!;
    Object.assign(pack, {
      status: 'ready',
      sizeBytes: 3 * 1024 * 1024,
      builtAt: pack.createdAt,
    } satisfies Partial<MapPack>);
    const lists = vi.mocked(client.listMapPacks);
    await act(() => vi.advanceTimersByTimeAsync(pollDelay(0)));
    await vi.waitFor(() => expect(screen.queryByText('Being built')).toBeNull());
    expect(build().disabled).toBe(false);
    expect(screen.queryByText(/A map pack is being built/)).toBeNull();
    // Nothing building: no more polls.
    const calls = lists.mock?.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(POLL.maxMs * 3));
    expect(lists.mock?.calls.length).toBe(calls);
  });

  it('checks again when the tab gets focus', async () => {
    const { client } = await renderSignedIn(sampleData(), '#/maps');
    await packList();
    const lists = vi.spyOn(client, 'listMapPacks');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await vi.waitFor(() => expect(lists).toHaveBeenCalledTimes(1));
  });
});
