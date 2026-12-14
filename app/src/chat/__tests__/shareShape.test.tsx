// Sharing a pin, line or area in a direct message: the composer on its stand-in map, sending over
// the chat's fake radio (no backend, nothing on the club map).
import { DRAW_TOOLS } from '@huntclub/shared';
import {
  AppMessageType,
  SHARED_SHAPE_LIMITS,
  SharedShapeKind,
  type AppMessage,
  type LatLon,
} from '@huntclub/mesh';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { CHAT_DALE, fakeChatRadio } from '../../test-utils/chatFixtures';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { inTheme } from '../../test-utils/themeAudit';
import { CONTROL_LABELS } from '../../map/components/MapControls';
import { CENTER_ON_ME_ZOOM } from '../../map/geo';
import { ChatRadioContext } from '../ChatRadio';
import { AttachMenu } from '../ChatThread';
import { chatStore } from '../chatStore';
import { directConversation } from '../model';
import { ShareShapeScreen } from '../ShareShapeScreen';
import { pointsReadout, shapeCopy } from '../shapes';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const HERE: LatLon = { lat: 46.35812, lon: -94.20031 };
const mockLocate = jest.fn(async (): Promise<LatLon | null> => HERE);
jest.mock('../../map/useYourLocation', () => ({
  useYourLocation: () => ({ position: null, locate: mockLocate }),
}));

const NOW = Date.parse('2026-12-05T15:00:00Z');
const ROUTE: [number, number][] = [
  [-94.20031, 46.35812],
  [-94.19876, 46.35907],
  [-94.19802, 46.36044],
];

async function compose(kind: SharedShapeKind, { here = false } = {}) {
  const radio = fakeChatRadio();
  const onClose = jest.fn();
  await render(
    await inTheme(
      <ChatRadioContext.Provider value={radio}>
        <ShareShapeScreen
          peer={CHAT_DALE}
          kind={kind}
          here={here}
          onClose={onClose}
          now={() => NOW}
        />
      </ChatRadioContext.Provider>,
      'dark',
    ),
  );
  await act(async () => undefined); // the first location fix
  return { radio, onClose };
}

const tapMap = ([lon, lat]: [number, number]) =>
  fireEvent(screen.getByTestId('map'), 'press', { nativeEvent: { lngLat: [lon, lat] } });
const send = () => fireEvent.press(screen.getByRole('button', { name: shapeCopy.send }));
const sent = (radio: ReturnType<typeof fakeChatRadio>) =>
  radio.client.sentApp.map(({ message, opts }) => ({ message, opts }));
const shapeOf = (message: AppMessage) => {
  if (message.type !== AppMessageType.SharedShape) throw new Error('not a shape');
  return message;
};

beforeEach(() => mockLocate.mockClear());

describe('ShareShapeScreen', () => {
  it('pins where the phone is and sends it to that hunter only, with an ack', async () => {
    const { radio, onClose } = await compose(SharedShapeKind.Pin, { here: true });
    expect(screen.getByText('Pin for Dale', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getAllByTestId('shared-pin')).toHaveLength(1);

    await send();
    const { message, opts } = sent(radio)[0]!;
    expect(opts).toEqual({ to: CHAT_DALE, wantAck: true });
    expect(shapeOf(message)).toEqual(
      expect.objectContaining({ shape: SharedShapeKind.Pin, points: [HERE] }),
    );
    expect(onClose).toHaveBeenCalled();
    const item = chatStore.getSnapshot().at(-1)!;
    expect([item.kind, item.conversation]).toEqual(['shape', directConversation(CHAT_DALE)]);
  });

  it('says so when the phone does not know where it is, and drops the pin on a press', async () => {
    mockLocate.mockResolvedValueOnce(null);
    const { radio } = await compose(SharedShapeKind.Pin, { here: true });
    expect(screen.getByText(shapeCopy.noLocation, { includeHiddenElements: true })).toBeTruthy();
    await send();
    expect(radio.client.sentApp).toHaveLength(0);

    await fireEvent(screen.getByTestId('map'), 'longPress', {
      nativeEvent: { lngLat: ROUTE[1] },
    });
    await send();
    expect(shapeOf(sent(radio)[0]!.message).points).toEqual([
      { lat: ROUTE[1]![1], lon: ROUTE[1]![0] },
    ]);
  });
});

describe('ShareShapeScreen', () => {
  it('draws a line point by point, with its label, against the most one message takes', async () => {
    const { radio } = await compose(SharedShapeKind.Line);
    for (const at of ROUTE) await tapMap(at);
    expect(screen.getByText(pointsReadout(3), { includeHiddenElements: true })).toBeTruthy();
    // A line stays open: its first point never closes it, and there is no Close shape.
    expect(screen.queryByLabelText(/closes the shape/)).toBeNull();
    expect(screen.queryByLabelText(DRAW_TOOLS.close, { includeHiddenElements: true })).toBeNull();
    await fireEvent.changeText(
      screen.getByLabelText(shapeCopy.label, { includeHiddenElements: true }),
      'Drag out this way',
    );
    await send();
    const shape = shapeOf(sent(radio)[0]!.message);
    expect(shape).toEqual(
      expect.objectContaining({ shape: SharedShapeKind.Line, label: 'Drag out this way' }),
    );
    expect(shape.points).toHaveLength(3);
  });

  it('has Find me on its map, which centres on the phone', async () => {
    await compose(SharedShapeKind.Area);
    fakeCamera.flyTo.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.findMe }));
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith({
        center: [HERE.lon, HERE.lat],
        zoom: CENTER_ON_ME_ZOOM,
      }),
    );
  });

  it('takes no more points than fit one radio message', async () => {
    await compose(SharedShapeKind.Line);
    for (let i = 0; i <= SHARED_SHAPE_LIMITS.maxPoints; i++)
      await tapMap([-94.2 + i * 1e-4, 46.358 + (i % 2) * 1e-4]);
    expect(screen.getAllByTestId('corner')).toHaveLength(SHARED_SHAPE_LIMITS.maxPoints);
  });
});

describe('ShareShapeScreen', () => {
  it('sends an area only once it is closed', async () => {
    const { radio } = await compose(SharedShapeKind.Area);
    for (const at of ROUTE) await tapMap(at);
    await send();
    expect(screen.getByText(shapeCopy.closeFirst, { includeHiddenElements: true })).toBeTruthy();
    expect(radio.client.sentApp).toHaveLength(0);

    await fireEvent.press(screen.getByLabelText(/closes the shape/));
    await send();
    const area = shapeOf(sent(radio)[0]!.message);
    expect([area.shape, area.points.length]).toEqual([SharedShapeKind.Area, 3]);
  });
});

// Audit 2026-12-13: the toggle did not say whether its menu was open.
it('Share on map says whether its menu is open', async () => {
  const menu = (attaching: boolean) => (
    <AttachMenu
      peerName="Dale"
      attaching={attaching}
      onToggle={jest.fn()}
      disabled={false}
      compose={jest.fn()}
    />
  );
  const toggle = () => screen.getByRole('button', { name: shapeCopy.attachSpoken('Dale') });
  const view = await render(menu(false));
  expect(toggle().props.accessibilityState).toMatchObject({ expanded: false });
  await view.rerender(menu(true));
  expect(toggle().props.accessibilityState).toMatchObject({ expanded: true });
});
