import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatConnector } from '../../chat/ChatConnector';
import { useUnreadTotal } from '../../chat/unread';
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
import { TABS, tabAccessibilityLabel, unreadBadgeText } from '../../navigation/tabs';
import { useShortWindow } from '../../map/useShortWindow';
import { NoticeConnector } from '../../notifications/NoticeConnector';
import { SafetyLayer } from '../../safety/SafetyLayer';
import { makeUiStyles, maxFontScale, sizes, uiText, useUiTheme } from '../../theme';

export default function TabLayout() {
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ui = useUiTheme();
  const styles = useStyles();
  const onboarded = useOnboarded();
  // A phone on its side: one tap target tall, each word beside its icon (the web's rule).
  const short = useShortWindow();
  const unread = useUnreadTotal();

  if (onboarded === undefined) return null;
  // First launch: onboarding once, then straight to the tabs.
  if (!onboarded) return <Redirect href={ONBOARDING_ROUTE} />;

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: ui.colors.background },
          // Redesign spec 6.2: the selected tab in --foreground with its mark on the bar's top
          // edge; the others in --muted-foreground. No orange.
          tabBarActiveTintColor: ui.colors.foreground,
          tabBarInactiveTintColor: ui.colors['muted-foreground'],
          tabBarStyle: {
            backgroundColor: ui.colors.background,
            borderTopColor: ui.colors.border,
            // Includes the bottom safe-area inset (home indicator, Android gesture bar).
            height: tabBarHeight({ fontScale, bottomInset: insets.bottom, short }),
          },
          tabBarItemStyle: styles.item,
          tabBarLabelPosition: tabLabelPosition(short),
          tabBarIconStyle: styles.icon,
          tabBarLabel: ({ color, children }) => (
            <Text
              maxFontSizeMultiplier={maxFontScale}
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
            options={{
              title,
              tabBarAccessibilityLabel: tabAccessibilityLabel(
                accessibilityLabel,
                name === 'chat' ? unread : 0,
              ),
              // Unread messages on the Chat tab, in the unread-badge red (the alert token).
              tabBarBadge: name === 'chat' && unread > 0 ? unreadBadgeText(unread) : undefined,
              tabBarBadgeStyle: styles.badge,
              // The word label is spoken; the icon is decoration. The selected tab's mark sits
              // on the bar's top edge, above its icon.
              tabBarIcon: ({ color, focused }) => (
                <>
                  {focused && !short ? (
                    <View testID={`tab-indicator-${name}`} style={styles.indicator} />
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
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  item: { minHeight: sizes.minTapTarget, paddingVertical: TAB_BAR_PADDING },
  // A fixed icon box on every phone (the library's default box changes with the screen size).
  icon: { width: TAB_ICON_SIZE, height: TAB_ICON_SIZE },
  label: { ...uiText('tabLabel'), textAlign: 'center' },
  badge: {
    ...uiText('badge'),
    backgroundColor: ui.colors.alert,
    color: ui.colors['alert-foreground'],
  },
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
    backgroundColor: ui.colors.foreground,
  },
}));
