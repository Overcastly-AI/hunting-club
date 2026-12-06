import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';

import { PUBLIC_LAND_COLOR } from '../mapStyle';
import { PUBLIC_LAND_MANAGERS, publicLandClassOf } from '../publicLand';

describe('public land classes', () => {
  it('names every class, and only `other` takes no manager type of its own', () => {
    expect(Object.keys(PUBLIC_LAND_MANAGERS)).toEqual([...PUBLIC_LAND_CLASSES]);
    expect(
      PUBLIC_LAND_CLASSES.filter((id) => PUBLIC_LAND_MANAGERS[id].managerTypes.length === 0),
    ).toEqual(['other']);
  });

  it.each([
    ['FED', 'federal'],
    ['STAT', 'state'],
    ['TERR', 'state'],
    ['LOC', 'local'],
    ['DIST', 'local'],
    ['TRIB', 'tribal'],
    ['NGO', 'conservation'],
    ['PVT', 'conservation'],
    ['JNT', 'other'],
    ['UNK', 'other'],
    ['', 'other'],
  ])('files manager type %p as %s', (type, id) => {
    expect(publicLandClassOf(type)).toBe(id);
  });

  it("colours each manager type in its class's palette colour, the rest in other's", () => {
    const [op, input, ...rest] = PUBLIC_LAND_COLOR;
    expect([op, input]).toEqual(['match', ['get', 'Mang_Type']]);
    const fallback = rest.pop();
    expect(fallback).toBe(publicLand.colors.other);
    const byType: Record<string, unknown> = {};
    for (let i = 0; i < rest.length; i += 2)
      for (const type of rest[i] as string[]) byType[type] = rest[i + 1];
    for (const [type, color] of Object.entries(byType))
      expect(color).toBe(publicLand.colors[publicLandClassOf(type)]);
    expect(Object.keys(byType).sort()).toEqual(
      PUBLIC_LAND_CLASSES.flatMap((id) => PUBLIC_LAND_MANAGERS[id].managerTypes).sort(),
    );
  });
});
