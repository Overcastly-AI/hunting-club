import { darkTheme, LADDER_STAND_GLYPH, LADDER_STAND_GLYPH_NAME } from '@huntclub/design';
import { STAND_TYPE_ICON_NAMES, STAND_TYPES } from '@huntclub/shared';
import { render, screen } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

import { sizes } from '../../theme';
import { NorthIcon, STAND_ICON_COMPONENTS, StandTypeIcon, WindArrowIcon } from '../icons';

type Node = ReactTestRendererJSON;

/** The Lucide Svg roots rendered (each carries `className="lucide lucide-<name>"`). */
function drawnIcons(): Node[] {
  const json = screen.toJSON() as Node | Node[] | null;
  const found: Node[] = [];
  const visit = (node: Node | string) => {
    if (typeof node === 'string') return;
    if (String(node.props.className ?? '').startsWith('lucide ')) found.push(node);
    else node.children?.forEach(visit);
  };
  (json === null ? [] : Array.isArray(json) ? json : [json]).forEach(visit);
  return found;
}

describe('icons (Lucide)', () => {
  it.each(STAND_TYPES)('draws the shared Lucide icon for stand type %s', (type) => {
    expect(STAND_ICON_COMPONENTS[STAND_TYPE_ICON_NAMES[type]].displayName).toBe(
      STAND_TYPE_ICON_NAMES[type],
    );
  });

  it('gives every stand type its own icon', () => {
    const icons = new Set(
      STAND_TYPES.map((type) => STAND_ICON_COMPONENTS[STAND_TYPE_ICON_NAMES[type]]),
    );
    expect(icons.size).toBe(STAND_TYPES.length);
  });

  it('draws control icons in the theme text colour at the icon size, hidden from screen readers', async () => {
    await render(
      <>
        <NorthIcon />
        <StandTypeIcon type="ladder" />
      </>,
    );
    const icons = drawnIcons();
    expect(icons.map((n) => n.props.className)).toEqual([
      'lucide lucide-navigation-2',
      `lucide lucide-${LADDER_STAND_GLYPH_NAME}`,
    ]);
    for (const icon of icons) {
      // The north needle is red (alert): the map's only other red, with the unread badge.
      const north = icon.props.className === 'lucide lucide-navigation-2';
      expect(icon.props).toMatchObject({
        stroke: north ? darkTheme.colors.alert : darkTheme.colors.text,
        width: sizes.icon,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      });
    }
  });

  it('draws a ladder stand as the shared glyph, not an arrow that reads as upload', async () => {
    await render(<StandTypeIcon type="ladder" />);
    const drawn: string[] = [];
    const visit = (node: Node | string) => {
      if (typeof node === 'string') return;
      if (typeof node.props.d === 'string') drawn.push(node.props.d);
      node.children?.forEach(visit);
    };
    visit(drawnIcons()[0]!);
    expect(drawn).toEqual(LADDER_STAND_GLYPH.map(([, { d }]) => d));
  });

  it("draws a stand marker's icon at the 16 px it asks for", async () => {
    await render(<StandTypeIcon type="tree_stand" size={16} />);
    expect(drawnIcons()[0]!.props.width).toBe(16);
  });

  it('turns the wind arrow toward where the wind blows, in the wind colour', async () => {
    await render(<WindArrowIcon towardDeg={90} />);
    const [arrow] = drawnIcons();
    expect(arrow!.props.stroke).toBe(darkTheme.colors.wind);
    expect(arrow!.props.transform).toEqual([{ rotate: '90deg' }]);
  });
});
