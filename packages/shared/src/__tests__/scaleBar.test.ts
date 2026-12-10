import { scaleBar, scaleBarLabel, SCALE_STEPS_FEET } from '../scaleBar';
import { FEET_PER_METRE, FEET_PER_MILE, METRES_PER_MILE } from '../units';

const metres = (feet: number) => feet / FEET_PER_METRE;

describe('scaleBar', () => {
  it('picks the longest round length that fits, in feet then miles', () => {
    expect(scaleBar(1, 200)).toMatchObject({ label: '500 ft' });
    expect(scaleBar(1, 200).length).toBeCloseTo(metres(500));
    expect(scaleBar(3, 140)).toMatchObject({ label: '1000 ft' });
    expect(scaleBar(10, 140)).toMatchObject({ label: '½ mi' });
    expect(scaleBar(20, 140)).toMatchObject({ label: '1 mi' });
    expect(scaleBar(50, 140)).toMatchObject({ label: '2 mi' });
    expect(scaleBar(300, 140)).toMatchObject({ label: '25 mi' });
  });

  it('keeps both the 200 ft and 250 ft steps', () => {
    // 1 m per unit: 200 ft is 61 units, 250 ft is 76.2.
    expect(scaleBar(1, 70).label).toBe('200 ft');
    expect(scaleBar(1, 80).label).toBe('250 ft');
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
      '250 ft',
      '500 ft',
      '1000 ft',
      '2000 ft',
      '½ mi',
      '1 mi',
      '2 mi',
      '5 mi',
      '10 mi',
      '25 mi',
    ]);
  });
});

describe('units', () => {
  it('a mile is 5280 ft, about 1609.34 m', () => {
    expect(METRES_PER_MILE * FEET_PER_METRE).toBeCloseTo(FEET_PER_MILE);
    expect(METRES_PER_MILE).toBeCloseTo(1609.344, 2);
  });
});
