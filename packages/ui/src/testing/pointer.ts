// A PointerEvent for jsdom tests, shared by packages/ui and web.

/**
 * jsdom's PointerEvent drops the mouse fields (clientX, button) a test gives it: a MouseEvent
 * with a pointerId stands in, as browsers' PointerEvent is.
 */
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(
    type: string,
    init: MouseEventInit & { pointerId?: number; pointerType?: string; timeStamp?: number } = {},
  ) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
    // A given time, so a test can make a slow drag or a flick.
    if (init.timeStamp !== undefined)
      Object.defineProperty(this, 'timeStamp', { value: init.timeStamp });
    // jsdom's MouseEvent has no movement: a still pointer (0, 0) is how a browser moves one when
    // the page under it changes.
    for (const key of ['movementX', 'movementY'] as const)
      if (init[key] !== undefined) Object.defineProperty(this, key, { value: init[key] });
  }
}

/** Installs the stand-in PointerEvent around each test of the calling file. */
export function stubPointerEvents() {
  beforeEach(() => vi.stubGlobal('PointerEvent', TestPointerEvent));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
