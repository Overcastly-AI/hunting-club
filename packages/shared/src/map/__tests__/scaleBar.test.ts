import { SCALE_BAR_MIN_SHARE, scaleBar, scaleBarLabel, SCALE_STEPS_FEET } from '../scaleBar';
import { EARTH_CIRCUMFERENCE_METRES, mapWorldSize } from '../../tiles/maps';
import { FEET_PER_METRE, FEET_PER_MILE, METRES_PER_MILE } from '../../units';

const metres = (feet: number) => feet / FEET_PER_METRE;

describe('scaleBar', () => {
  it('picks the longest round length that fits, in feet then miles', () => {
    expect(scaleBar(1, 200)).toMatchObject({ label: '500 ft' });
    expect(scaleBar(1, 200).length).toBeCloseTo(metres(500));
    expect(scaleBar(3, 140)).toMatchObject({ label: '1,000 ft' });
    expect(scaleBar(10, 140)).toMatchObject({ label: '½ mi' });
    expect(scaleBar(20, 140)).toMatchObject({ label: '1 mi' });
    expect(scaleBar(50, 140)).toMatchObject({ label: '2 mi' });
    expect(scaleBar(300, 140)).toMatchObject({ label: '25 mi' });
  });

  it('steps 1-2-5: 200 ft up to where 500 ft fits', () => {
    // 1 m per unit: 200 ft is 61 units, 500 ft is 152.4.
    expect(scaleBar(1, 70).label).toBe('200 ft');
    expect(scaleBar(1, 150).label).toBe('200 ft');
    expect(scaleBar(1, 153).label).toBe('500 ft');
  });

  it('never draws longer than the room, down to the shortest step', () => {
    for (const mpu of [0.05, 0.3, 1, 2.7, 9, 40, 120]) {
      for (const max of [56, 140]) {
        const bar = scaleBar(mpu, max);
        if (bar.label !== '50 ft') expect(bar.length).toBeLessThanOrEqual(max);
      }
    }
    expect(scaleBar(10, 1).label).toBe('50 ft');
    expect(scaleBar(10, 1).length).toBeCloseTo(metres(50) / 10);
  });

  it('measures the bar in the caller’s units', () => {
    expect(scaleBar(2, 140).length).toBeCloseTo(metres(500) / 2);
  });
});

describe('scaleBarLabel', () => {
  it('reads feet under half a mile, then miles', () => {
    expect(SCALE_STEPS_FEET.map(scaleBarLabel)).toEqual([
      '50 ft',
      '100 ft',
      '200 ft',
      '500 ft',
      '1,000 ft',
      '2,000 ft',
      '½ mi',
      '1 mi',
      '2 mi',
      '5 mi',
      '10 mi',
      '25 mi',
      '50 mi',
      '100 mi',
      '200 mi',
      '500 mi',
      '1,000 mi',
      '2,000 mi',
      '5,000 mi',
    ]);
  });
});

describe('the shortest bar (UI Director, 2026-12-11: a 2.5 px stub beside "25 mi")', () => {
  it('rises at most 2.5 times a step, so the bar is never under 40% of its room', () => {
    expect(SCALE_BAR_MIN_SHARE).toBe(0.4);
    for (const [i, feet] of SCALE_STEPS_FEET.entries())
      if (i) expect(SCALE_STEPS_FEET[i - 1]! / feet).toBeGreaterThanOrEqual(SCALE_BAR_MIN_SHARE);
  });

  it('holds from the shortest step to the longest, in either room', () => {
    for (const max of [56, 140]) {
      const shortest = metres(SCALE_STEPS_FEET[0]) / max;
      const longest = metres(SCALE_STEPS_FEET[SCALE_STEPS_FEET.length - 1]!) / max;
      for (let mpu = shortest; mpu <= longest; mpu *= 1.07)
        expect(scaleBar(mpu, max).length).toBeGreaterThanOrEqual(SCALE_BAR_MIN_SHARE * max - 1e-9);
    }
  });

  it('reaches the whole world: the equator at the app’s zoom 0 still draws a long bar', () => {
    const atZoom0 = EARTH_CIRCUMFERENCE_METRES / mapWorldSize(0);
    expect(scaleBar(atZoom0, 140)).toMatchObject({ label: '5,000 mi' });
    expect(scaleBar(atZoom0, 140).length).toBeGreaterThanOrEqual(SCALE_BAR_MIN_SHARE * 140);
  });
});

describe('units', () => {
  it('a mile is 5280 ft, exactly 1609.344 m', () => {
    expect(METRES_PER_MILE).toBe(1609.344);
    expect(METRES_PER_MILE * FEET_PER_METRE).toBeCloseTo(FEET_PER_MILE, 2);
  });
});
