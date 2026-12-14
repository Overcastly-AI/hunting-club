// The slide itself: a drag that starts on the thumb is the slider's, from first touch to release,
// and only a deliberate one confirms.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Animated, StyleSheet } from 'react-native';

import { dragSlide, layoutSlide, releaseSlide, slideThumb } from '../../test-utils/slideGesture';
import { SlideToConfirm } from '../SlideToConfirm';

const LABEL = 'Slide to check in';

async function show(props: { disabled?: boolean } = {}) {
  const onConfirm = jest.fn();
  await render(<SlideToConfirm label={LABEL} onConfirm={onConfirm} {...props} />);
  await layoutSlide(LABEL);
  return onConfirm;
}

/** Where the thumb is drawn along the track. */
const thumbOffset = () => {
  const { transform } = StyleSheet.flatten(slideThumb().props.style) as {
    transform: { translateX: number }[];
  };
  return transform[0]!.translateX;
};

afterEach(() => jest.restoreAllMocks());

describe('SlideToConfirm', () => {
  it('takes a touch on the thumb at once, and never hands the drag on', async () => {
    await show();
    const thumb = slideThumb();
    // Claimed on first contact (and in the capture phase, before anything under the finger).
    expect(thumb.props.onStartShouldSetResponder()).toBe(true);
    const touchDown = { nativeEvent: { touches: [{}] }, touchHistory: { numberActiveTouches: 1 } };
    expect(thumb.props.onStartShouldSetResponderCapture(touchDown)).toBe(true);
    // A parent ScrollView or sheet asking for it midway is refused; native parents are blocked.
    expect(thumb.props.onResponderTerminationRequest()).toBe(false);
    const { keptWhenAsked } = await dragSlide(thumb, 400);
    expect(keptWhenAsked).toBe(true);
  });

  it('confirms a drag all the way across', async () => {
    const onConfirm = await show();
    await dragSlide(slideThumb(), 400);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('confirms a sideways drag that wanders a little up or down', async () => {
    const onConfirm = await show();
    await dragSlide(slideThumb(), 400, { dy: 30 });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('snaps back from a partial drag without confirming', async () => {
    const spring = jest.spyOn(Animated, 'spring');
    const onConfirm = await show();
    const thumb = slideThumb();
    await dragSlide(thumb, 150, { release: false });
    // The thumb follows the finger...
    expect(thumbOffset()).toBe(150);
    await releaseSlide(thumb);
    // ...and springs home on release (the spring itself runs on the native driver).
    expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('ignores a short accidental swipe and a drag the wrong way', async () => {
    const onConfirm = await show();
    await dragSlide(slideThumb(), 30);
    await dragSlide(slideThumb(), -200);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('SlideToConfirm', () => {
  it('does not take the touch while disabled', async () => {
    const onConfirm = await show({ disabled: true });
    expect(slideThumb().props.onStartShouldSetResponder()).toBe(false);
    expect(slideThumb().props.onMoveShouldSetResponder()).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirms with the screen reader activate action instead of a drag', async () => {
    const onConfirm = await show();
    const track = screen.getByRole('button', { name: LABEL });
    expect(track.props.accessibilityActions).toEqual([{ name: 'activate', label: LABEL }]);
    await fireEvent(track, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('does not confirm with the activate action while disabled', async () => {
    const onConfirm = await show({ disabled: true });
    await fireEvent(screen.getByRole('button', { name: LABEL }), 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
