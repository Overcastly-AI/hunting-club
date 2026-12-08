import {
  lastKnownPlace,
  persistLastKnownPlace,
  recordFix,
  resetLastKnownPlaceForTests,
} from '../lastKnownPlace';

const flush = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(resetLastKnownPlaceForTests);

describe('lastKnownPlace', () => {
  it('keeps each fix rounded to about a kilometre, never a precise position', () => {
    recordFix({ lat: 46.358123, lon: -94.200311 });
    expect(lastKnownPlace.get()).toEqual({ lat: 46.36, lon: -94.2 });
  });

  it('tells its listeners only when the place changes', () => {
    const listener = jest.fn();
    const off = lastKnownPlace.subscribe(listener);
    recordFix({ lat: 46.358, lon: -94.2 });
    recordFix({ lat: 46.361, lon: -94.201 }); // the same place, rounded
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    recordFix({ lat: 40, lon: -77 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('persistLastKnownPlace', () => {
  it('loads the saved place, then saves each new one', async () => {
    const storage = {
      load: jest.fn().mockResolvedValue({ lat: 40.79, lon: -77.85 }),
      save: jest.fn().mockResolvedValue(undefined),
    };
    const stop = persistLastKnownPlace(storage);
    await flush();
    expect(lastKnownPlace.get()).toEqual({ lat: 40.79, lon: -77.85 });
    recordFix({ lat: 46.358, lon: -94.2 });
    expect(storage.save).toHaveBeenLastCalledWith({ lat: 46.36, lon: -94.2 });
    stop();
    recordFix({ lat: 30, lon: -90 });
    expect(storage.save).toHaveBeenCalledTimes(2); // the loaded place, then the fix; none after
  });

  it('never lets a saved place replace a fix from this run', async () => {
    let resolve: (at: { lat: number; lon: number }) => void = () => undefined;
    const storage = {
      load: () => new Promise<{ lat: number; lon: number }>((r) => (resolve = r)),
      save: jest.fn().mockResolvedValue(undefined),
    };
    persistLastKnownPlace(storage);
    recordFix({ lat: 46.358, lon: -94.2 });
    resolve({ lat: 40.79, lon: -77.85 });
    await flush();
    expect(lastKnownPlace.get()).toEqual({ lat: 46.36, lon: -94.2 });
  });

  it('drops a failed read or write: the maps then open on their regional default', async () => {
    const storage = {
      load: jest.fn().mockRejectedValue(new Error('disk')),
      save: jest.fn().mockRejectedValue(new Error('disk')),
    };
    persistLastKnownPlace(storage);
    await flush();
    expect(lastKnownPlace.get()).toBeNull();
    recordFix({ lat: 46.358, lon: -94.2 });
    await flush();
    expect(lastKnownPlace.get()).toEqual({ lat: 46.36, lon: -94.2 });
  });
});
