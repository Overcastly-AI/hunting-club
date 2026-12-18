import { ClubDetailsSchema, ClubSchema } from '../club/club';
import { checkClubDetails, CLUB_DETAILS_PROBLEMS } from '../club/clubSettings';
import {
  LORA_REGION_CODES,
  LORA_REGIONS,
  loraRegion,
  loraRegionLabel,
  propertyRegion,
  regionAt,
} from '../loraRegions';

/** A small square property line round a point. */
const squareAt = (lon: number, lat: number) => ({
  type: 'Polygon' as const,
  coordinates: [
    [
      [lon - 0.01, lat - 0.01],
      [lon + 0.01, lat - 0.01],
      [lon + 0.01, lat + 0.01],
      [lon - 0.01, lat + 0.01],
      [lon - 0.01, lat - 0.01],
    ],
  ],
});

describe('LoRa regions', () => {
  it('names each region once, in plain words with its band', () => {
    expect(new Set(LORA_REGION_CODES).size).toBe(LORA_REGIONS.length);
    expect(loraRegionLabel(loraRegion('US')!)).toBe('United States and Canada (915 MHz)');
    expect(loraRegionLabel(loraRegion('EU_868')!)).toBe('Europe and the UK (868 MHz)');
    expect(loraRegion('XX')).toBeUndefined();
  });

  it('finds the region a property is in, the narrower country first', () => {
    const cases: [string, number, number][] = [
      ['US', -83.6, 32.8], // Macon, Georgia
      ['US', -114, 51], // Alberta
      ['EU_868', 2.35, 48.85], // Paris
      ['EU_868', -3.2, 55.95], // Edinburgh
      ['UA_868', 30.5, 50.45], // Kyiv
      ['RU', 37.6, 55.75], // Moscow
      ['ANZ', 151.2, -33.87], // Sydney
      ['NZ_865', 174.8, -41.3], // Wellington
      ['BR_902', -47.9, -15.8], // Brasilia
      ['JP', 139.7, 35.7], // Tokyo
      ['TH', 100.5, 13.75], // Bangkok
    ];
    for (const [code, lon, lat] of cases)
      expect([code, regionAt(lon, lat)?.code]).toEqual([code, code]);
    expect(regionAt(-30, -50)).toBeNull(); // the South Atlantic
    expect(propertyRegion(squareAt(-83.6, 32.8))?.code).toBe('US');
    expect(propertyRegion(undefined)).toBeNull();
  });

  it('saves only a listed region, but still reads a club saved before the list', () => {
    const details = { name: 'Oak Ridge', region: 'EU_868', overdueGraceMinutes: 30 };
    expect(ClubDetailsSchema.safeParse(details).success).toBe(true);
    expect(ClubDetailsSchema.safeParse({ ...details, region: 'EU_869' }).success).toBe(false);
    expect(checkClubDetails({ ...details, region: 'eu_869', overdueGraceMinutes: '30' })).toEqual({
      ok: false,
      problems: { region: CLUB_DETAILS_PROBLEMS.region },
    });
    const stored = ClubSchema.safeParse({
      id: '7b1f2c1e-8a77-4d8e-9a65-0e7c3f8d2a11',
      ...details,
      region: 'EU_869',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(stored.success).toBe(true);
  });
});
