import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatConnector } from '../../chat/ChatConnector';
import { unreadHref } from '../../chat/routes';
import { unreadStore, unreadTarget, useUnreadTotal } from '../../chat/unread';
import { ONBOARDING_ROUTE } from '../../onboarding/routes';
import { useOnboarded } from '../../onboarding/useOnboarded';
import {
  LIBRARY_TAB_ITEM_PADDING,
  TAB_BAR_PADDING,
  TAB_ICON_GAP,
  TAB_ICON_SIZE,
  TAB_INDICATOR,
  TAB_LABEL_BESIDE_GAP,
  tabBarHeight,
  tabLabelLines,
  tabLabelPosition,
} from '../../navigation/tabBarLayout';
import {
  TABS,
  tabAccessibilityLabel,
  unreadBadgeStyle,
  unreadBadgeText,
} from '../../navigation/tabs';
import { openAppUrl } from '../../navigation/openAppUrl';
import { TabBarMapSurface, useTabBarTheme } from '../../navigation/tabBarTheme';
import { useShortWindow } from '../../map/useShortWindow';
import { NoticeConnector } from '../../notifications/NoticeConnector';
import { SafetyLayer } from '../../safety/SafetyLayer';
import {
  makeUiStyles,
  sizes,
  uiText,
  uiThemes,
  useTextScale,
  useUiTheme,
  type ThemeName,
} from '../../theme';

export default function TabLayout() {
  const { scale: fontScale, maxMultiplier } = useTextScale();
  const insets = useSafeAreaInsets();
  const ui = useUiTheme();
  const styles = useStyles();
  const onboarded = useOnboarded();
  // A phone on its side: one tap target tall, each word beside its icon (the web's rule).
  const short = useShortWindow();
  const unread = useUnreadTotal();
  // The Map tab's surfaces' theme, while its map shows (usePublishTabBarMapSurface): the bar
  // takes it under the map (Red light's reds, Night Scout's dark), the app's on the other tabs.
  const [mapSurface, setMapSurface] = useState<ThemeName | null>(null);
  const bar = uiThemes[useTabBarTheme(mapSurface)];

  if (onboarded === undefined) return null;
  // First launch: onboarding once, then straight to the tabs.
  if (!onboarded) return <Redirect href={ONBOARDING_ROUTE} />;

  return (
    <TabBarMapSurface.Provider value={setMapSurface}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: ui.colors.background },
          // Redesign spec 6.2: the selected tab in --foreground with its mark on the bar's top
          // edge; the others in --muted-foreground. No orange.
          tabBarActiveTintColor: bar.colors.foreground,
          tabBarInactiveTintColor: bar.colors['muted-foreground'],
          tabBarStyle: {
            backgroundColor: bar.colors.background,
            borderTopColor: bar.colors.border,
            // Includes the bottom safe-area inset (home indicator, Android gesture bar).
            height: tabBarHeight({ fontScale, bottomInset: insets.bottom, short }),
          },
          tabBarItemStyle: styles.item,
          tabBarLabelPosition: tabLabelPosition(short),
          tabBarIconStyle: styles.icon,
          tabBarLabel: ({ color, children }) => (
            <Text
              maxFontSizeMultiplier={maxMultiplier}
              numberOfLines={tabLabelLines(short)}
              style={[styles.label, short ? styles.labelBeside : styles.labelUnder, { color }]}
            >
              {children}
            </Text>
          ),
        }}
      >
        {TABS.map(({ name, title, accessibilityLabel, icon: Icon }) => (
          <Tabs.Screen
            key={name}
            name={name}
            // The Chat tab with unread opens straight at the first unread message, or a pick
            // between the conversations that have some.
            {...(name === 'chat' ? { listeners: { tabPress: openFirstUnread } } : {})}
            options={{
              title,
              tabBarAccessibilityLabel: tabAccessibilityLabel(
                accessibilityLabel,
                name === 'chat' ? unread : 0,
              ),
              // Unread messages on the Chat tab, in the unread-badge red (the alert token).
              tabBarBadge: name === 'chat' && unread > 0 ? unreadBadgeText(unread) : undefined,
              // In the bar's theme, its type at the hunter's Text size (styles.badge).
              tabBarBadgeStyle: [unreadBadgeStyle(bar), styles.badge],
              // The word label is spoken; the icon is decoration. The selected tab's mark sits
              // on the bar's top edge, above its icon.
              tabBarIcon: ({ color, focused }) => (
                <>
                  {focused && !short ? (
                    <View
                      testID={`tab-indicator-${name}`}
                      style={[styles.indicator, { backgroundColor: bar.colors.foreground }]}
                    />
                  ) : null}
                  <Icon
                    testID={`tab-icon-${name}`}
                    size={TAB_ICON_SIZE}
                    color={color}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  />
                </>
              ),
            }}
          />
        ))}
      </Tabs>
      <SafetyLayer />
      <ChatConnector />
      <NoticeConnector />
    </TabBarMapSurface.Provider>
  );
}

/** A Chat tab press with unread: to the first unread message (or the pick), not the tab as left. */
function openFirstUnread(event: { preventDefault(): void }) {
  const href = unreadHref(unreadTarget(unreadStore.list()), Date.now());
  if (!href) return;
  event.preventDefault();
  openAppUrl(href);
}

const useStyles = makeUiStyles(() => ({
  item: { minHeight: sizes.minTapTarget, paddingVertical: TAB_BAR_PADDING },
  // A fixed icon box on every phone (the library's default box changes with the screen size).
  icon: { width: TAB_ICON_SIZE, height: TAB_ICON_SIZE },
  label: { ...uiText('tabLabel'), textAlign: 'center' },
  // The unread badge's type at the Text size; its colours are the bar's (unreadBadgeStyle).
  badge: uiText('badge'),
  labelUnder: { marginTop: TAB_ICON_GAP },
  labelBeside: { marginStart: TAB_LABEL_BESIDE_GAP },
  // 24 x 2 on the bar's top edge: up past the item's padding and the library's.
  indicator: {
    position: 'absolute',
    top: -(TAB_BAR_PADDING + LIBRARY_TAB_ITEM_PADDING),
    alignSelf: 'center',
    width: TAB_INDICATOR.width,
    height: TAB_INDICATOR.height,
    borderBottomLeftRadius: TAB_INDICATOR.height,
    borderBottomRightRadius: TAB_INDICATOR.height,
  },
}));
