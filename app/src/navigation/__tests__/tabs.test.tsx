import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Dimensions, StyleSheet, Text } from 'react-native';

import { MOBILE_TAB_BAR_HEIGHT, uiThemes, type ThemeName } from '@huntclub/design';
import TabLayout from '../../app/(tabs)/_layout';
import { chatStore } from '../../chat/chatStore';
import { directConversation, groupConversation } from '../../chat/model';
import { CHAT_DALE, incomingText } from '../../test-utils/chatFixtures';
import { unreadStore } from '../../chat/unread';
import { sizes } from '../../theme';
import { TAB_ICON_SIZE, TAB_INDICATOR, TAB_LABEL_BESIDE_GAP, tabBarHeight } from '../tabBarLayout';
import { TABS, tabAccessibilityLabel, unreadBadgeText } from '../tabs';
import { usePublishTabBarMapSurface } from '../tabBarTheme';

// The tab layout's own data and radio layers are not what this test is about.
jest.mock('../../onboarding/useOnboarded', () => ({ useOnboarded: () => true }));
jest.mock('../../safety/SafetyLayer', () => ({ SafetyLayer: () => null }));
jest.mock('../../chat/ChatConnector', () => ({ ChatConnector: () => null }));
jest.mock('../../notifications/NoticeConnector', () => ({ NoticeConnector: () => null }));
// Whether the window is short (a phone on its side); `isShortWindow` is tested in @huntclub/design.
let mockShortWindow = false;
jest.mock('../../map/useShortWindow', () => ({ useShortWindow: () => mockShortWindow }));

async function renderTabs(mapSurface?: ThemeName) {
  const screens = Object.fromEntries(
    TABS.map(({ name, title }) => [`(tabs)/${name}`, () => <Text>{`${title} screen`}</Text>]),
  );
  // The Map tab's map, publishing its surfaces' theme as MapScreen does.
  if (mapSurface) screens['(tabs)/index'] = () => <MapPublishing theme={mapSurface} />;
  await renderRouter({ '(tabs)/_layout': TabLayout, ...screens }, { initialUrl: '/' });
}

function MapPublishing(props: { theme: ThemeName }) {
  usePublishTabBarMapSurface(props.theme);
  return <Text>Map screen</Text>;
}

/** The tab bar's own view: the one drawn with its top edge. */
const barStyle = () =>
  StyleSheet.flatten(
    screen.container.queryAll(
      (n) =>
        typeof n.type === 'string' &&
        StyleSheet.flatten(n.props.style)?.borderTopColor !== undefined &&
        StyleSheet.flatten(n.props.style)?.backgroundColor !== undefined,
    )[0]!.props.style,
  );

/** Lets what is waiting on the (fake) timers happen: a new badge, a link a tab press opened. */
const settle = () => act(async () => jest.runOnlyPendingTimers());

/** Presses a tab once the bar shows it (up to date), and lets where it goes land. */
async function pressTab(label: string) {
  await settle();
  const tab = await screen.findByLabelText(label);
  await fireEvent.press(tab);
  await settle();
}

/** The icons drawn for a tab (hidden from screen readers: the word label is spoken). */
const icons = (name: string) =>
  screen.getAllByTestId(`tab-icon-${name}`, { includeHiddenElements: true });

/** Colours a tab's icon is drawn in: the library draws it selected and not, and cross-fades. */
const iconColors = (name: string): unknown[] =>
  icons(name).map((icon) => icon.props.stroke ?? icon.props.color);

const UI = uiThemes.dark;

/** The selected tab's 24 x 2 mark on the bar's top edge (drawn in the selected icon's layer). */
const indicator = (name: string) =>
  screen.queryByTestId(`tab-indicator-${name}`, { includeHiddenElements: true });

describe('bottom tab bar', () => {
  it('lists Map, Chat and Club with Lucide icons (Check In opens from the map)', () => {
    expect(TABS.map((t) => [t.name, t.title, t.icon.displayName])).toEqual([
      ['index', 'Map', 'Map'],
      ['chat', 'Chat', 'MessageSquare'],
      ['party', 'Club', 'Users'],
    ]);
  });

  // These render on the Map tab: they run before the test that moves to Chat (the router keeps
  // its place across renders).
  it('on a short window (a phone on its side) is one tap target tall, each word beside its icon', async () => {
    mockShortWindow = true;
    try {
      await renderTabs();
      for (const { title } of TABS) {
        const [word] = await screen.findAllByText(title, { includeHiddenElements: true });
        expect(word!.props.numberOfLines).toBe(1);
        expect(StyleSheet.flatten(word!.props.style).marginStart).toBe(TAB_LABEL_BESIDE_GAP);
      }
      // The bar: the web's short height (48 px), grown only for this test's enlarged text, and
      // shorter than the bar upright.
      const { fontScale } = Dimensions.get('window');
      const height = tabBarHeight({ fontScale, bottomInset: 0, short: true });
      expect(height).toBeLessThan(tabBarHeight({ fontScale, bottomInset: 0 }));
      expect(tabBarHeight({ fontScale: 1, bottomInset: 0, short: true })).toBe(
        MOBILE_TAB_BAR_HEIGHT.short,
      );
      const bars = screen.container.queryAll(
        (n) => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.height === height,
      );
      expect(bars.length).toBeGreaterThan(0);
    } finally {
      mockShortWindow = false;
    }
  });

  it('upright, puts each word under its icon on up to two lines', async () => {
    await renderTabs();
    const [word] = await screen.findAllByText('Map', { includeHiddenElements: true });
    expect(word!.props.numberOfLines).toBe(2);
    expect(StyleSheet.flatten(word!.props.style).marginStart).toBeUndefined();
  });
});

describe('bottom tab bar', () => {
  it('shows unread messages on the Chat tab in the unread red, and says how many', async () => {
    await renderTabs();
    for (const n of [1, 2]) {
      await act(() =>
        chatStore.add({
          kind: 'text',
          id: `text:8192:${n}`,
          from: 0x2000,
          messageId: n,
          conversation: groupConversation('party'),
          fromName: 'Dale',
          mine: false,
          text: 'Seeing deer',
          at: n,
        }),
      );
    }
    const badge = await screen.findByText('2', { includeHiddenElements: true });
    expect(StyleSheet.flatten(badge.props.style)).toEqual(
      expect.objectContaining({
        backgroundColor: UI.colors.alert,
        color: UI.colors['alert-foreground'],
      }),
    );
    expect(screen.getByLabelText('Chat, 2 unread')).toBeTruthy();

    await act(() => unreadStore.view(groupConversation('party')));
    expect(screen.queryByText('2', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByLabelText('Chat')).toBeTruthy();
  });
});

describe('bottom tab bar', () => {
  it('shows an icon above every word label, the selected one in --foreground with its mark', async () => {
    await renderTabs();
    for (const { name, title, accessibilityLabel } of TABS) {
      expect(icons(name).length).toBeGreaterThan(0);
      expect(screen.getAllByText(title).length).toBeGreaterThan(0);
      expect(screen.getByLabelText(accessibilityLabel)).toBeTruthy();
    }
    // No orange in the tab bar (redesign spec 6.2).
    expect(iconColors('index')).toEqual(
      expect.arrayContaining([UI.colors.foreground, UI.colors['muted-foreground']]),
    );
    const mark = StyleSheet.flatten(indicator('index')!.props.style);
    expect([mark.width, mark.height, mark.backgroundColor]).toEqual([
      TAB_INDICATOR.width,
      TAB_INDICATOR.height,
      UI.colors.foreground,
    ]);

    await fireEvent.press(screen.getByLabelText('Chat'));
    expect(await screen.findByText('Chat screen')).toBeTruthy();
    expect(iconColors('chat')).toContain(UI.colors.foreground);
  });

  it('keeps every tab 48 px or taller, with room for icon and label above the safe area', () => {
    expect(TAB_ICON_SIZE).toBe(UI.control.icon);
    for (const bottomInset of [0, 34, 48]) {
      const height = tabBarHeight({ fontScale: 1, bottomInset }) - bottomInset;
      expect(height).toBeGreaterThanOrEqual(sizes.minTapTarget);
      expect(height).toBeGreaterThan(TAB_ICON_SIZE);
    }
  });

  it('caps a badge at 99+ and speaks the count with the tab', () => {
    expect(unreadBadgeText(3)).toBe('3');
    expect(unreadBadgeText(140)).toBe('99+');
    expect(tabAccessibilityLabel('Chat', 0)).toBe('Chat');
    expect(tabAccessibilityLabel('Chat', 3)).toBe('Chat, 3 unread');
  });
});

describe('bottom tab bar', () => {
  it('opens Chat at the first unread message, or the pick when several conversations have some', async () => {
    await renderTabs();
    await pressTab('Map');
    const party = groupConversation('party');
    const first = incomingText(party, 101, 10);
    await act(() => {
      chatStore.add(first);
      chatStore.add(incomingText(party, 102, 20));
    });
    await pressTab('Chat, 2 unread');
    expect(screen).toHavePathname('/chat');
    expect(screen).toHaveSearchParams({ conversation: party, message: first.id });

    await pressTab('Map');
    await act(() => chatStore.add(incomingText(directConversation(CHAT_DALE), 103, 30)));
    await pressTab('Chat, 3 unread');
    expect(screen).toHavePathname('/chat');
    expect(screen).toHaveSearchParams({ pick: expect.any(String) });

    for (const { conversation } of unreadStore.list())
      await act(() => unreadStore.view(conversation));
    await act(() => unreadStore.view(null));
  });
});

describe('bottom tab bar', () => {
  // UI Director's review of PR 370 (2026-12-11): under a Red light or Night Scout map the tab bar
  // is in the map's surfaces' theme, not a light strip; on the other tabs it is the app's.
  // (The app here is in its dark theme, so Red light's reds are the case that shows it.)
  it.each(['red'] as const)(
    'draws the bar under the Map tab in the map’s surfaces’ theme (%s), the app’s elsewhere',
    async (theme) => {
      await renderTabs(theme);
      await pressTab('Map');
      const map = uiThemes[theme];
      expect(barStyle()).toEqual(
        expect.objectContaining({
          backgroundColor: map.colors.background,
          borderTopColor: map.colors.border,
        }),
      );
      expect(iconColors('index')).toContain(map.colors.foreground);
      expect(iconColors('chat')).toContain(map.colors['muted-foreground']);
      expect(StyleSheet.flatten(indicator('index')!.props.style).backgroundColor).toBe(
        map.colors.foreground,
      );
      await pressTab('Chat');
      expect(barStyle().backgroundColor).toBe(UI.colors.background);
      expect(iconColors('chat')).toContain(UI.colors.foreground);
      await pressTab('Map');
    },
  );
});
