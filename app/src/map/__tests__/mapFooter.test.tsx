// The map's footer line (UI Director's review, 2026-12-10, as on the web): the scale bar and its
// length on the map picture's translucent backing, the credit on one line `footer.gap` px clear of
// it, and on a narrow phone the credit collapsed to "©" and its info button (a 48 px target).
import { mapChrome, mapPictures, sizes } from '@huntclub/design';
import { CREDIT_FIT, CREDIT_WORDS, DEFAULT_LAYER_CHOICES, mapCredits } from '@huntclub/shared';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MapFooter } from '../components/MapFooter';
import { SCALE_BACKING, ScaleBar } from '../components/ScaleBar';

const AT = { lat: 40.79, zoom: 15.5 };
const scale = () => StyleSheet.flatten(screen.getByLabelText(/^Scale: bar is/).props.style);

describe('the scale bar', () => {
  it('sits on the picture backing, padded 4 px on a small radius, where it was drawn', async () => {
    await render(<ScaleBar {...AT} />);
    const style = scale();
    expect(SCALE_BACKING).toBe(mapChrome.scale.backing);
    // A token: the map picture's halo at MAP_BACKING_ALPHA, never a raw colour.
    expect(style.backgroundColor).toBe(mapPictures.dark.backing);
    expect(style.padding).toBe(SCALE_BACKING.pad);
    expect(style.borderRadius).toBe(SCALE_BACKING.radius);
    // The backing grows round the bar, so the bar and its length stay on the footer line.
    expect(style.marginLeft).toBe(-SCALE_BACKING.pad);
    expect(style.marginBottom).toBe(-SCALE_BACKING.pad);
  });
});

describe('the footer line', () => {
  const credits = mapCredits(DEFAULT_LAYER_CHOICES);
  /** The room a 375 px phone's footer has: the map less its insets. */
  const phone375 = 375 - 2 * mapChrome.inset;

  it('keeps the credit 8 px clear of the scale backing', async () => {
    await render(<MapFooter {...AT} credits={credits} width={1280} />);
    expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
    const line = screen.getByTestId('map-credit').parent!.parent!.parent!;
    expect(StyleSheet.flatten(line.props.style).columnGap).toBe(mapChrome.footer.gap);
    // Wide: the whole credit, on one line, with no info button.
    expect(screen.getAllByTestId('map-credit')).toHaveLength(1);
    expect(screen.queryByTestId('map-credit-info')).toBeNull();
  });

  it('collapses the credit to "©" and its info button at 375 px, never a second line', async () => {
    await render(<MapFooter {...AT} credits={credits} width={phone375} />);
    expect(screen.queryAllByTestId('map-credit')).toHaveLength(0);
    expect(screen.getByText(CREDIT_WORDS.mark)).toBeTruthy();
    const info = screen.getByTestId('map-credit-info');
    // The icon's 48 px target.
    const slop = info.props.hitSlop as { left: number; right: number };
    expect(CREDIT_FIT.icon + slop.left + slop.right).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});
