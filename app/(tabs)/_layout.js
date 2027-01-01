import { Tabs, usePathname } from "expo-router";
import {
  PlatformPressable,
  useLinkBuilder,
  useLocale,
} from "expo-router/react-navigation";
import {
  Megaphone,
  MessageCircle,
  Settings,
  UserRound,
  Users,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import {
  Image,
  Animated as NativeAnimated,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Badge, useTheme } from "react-native-paper";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useEditableProfile } from "../../utils/profileSettings";
import { playNavigationHaptic } from "../../utils/navigationHaptics";
import {
  chatSlide,
  fetchUnreadCounts,
  getTabHold,
  isNotificationSliding,
  releaseTabHolds,
} from "../../services/notificationInbox";
import { useNotificationRefresh } from "../../hooks/useNotificationRefresh";

const TAB_ICONS = {
  chats: MessageCircle,
  announcements: Megaphone,
  contacts: Users,
  settings: Settings,
  profile: UserRound,
};

const BAR_HEIGHT = 64;
const BUBBLE_SIZE = 42;
const BAR_GAP = 12;

// keeps the previous tab on screen until the chat has finished sliding over it
const SLIDE_HOLD_SPEC = { animation: "timing", config: { duration: 700 } };

// the normal "shift" transition, plus the slide used when opening a notification
function tabSceneInterpolator(name, offset) {
  return ({ current }) => {
    const hold = getTabHold(name);
    const free = NativeAnimated.subtract(1, hold);
    const fade = current.progress.interpolate({
      inputRange: [-1, 0, 1],
      outputRange: [0, 1, 0],
    });
    const shift = current.progress.interpolate({
      inputRange: [-1, 0, 1],
      outputRange: [-50, 0, 50],
    });
    // chats enters from the right edge while the tab being left moves out beside
    // it, so they never overlap (native may draw the old tab on top)
    const slide =
      name === "chats"
        ? NativeAnimated.multiply(chatSlide, offset)
        : NativeAnimated.multiply(
          NativeAnimated.multiply(
            NativeAnimated.subtract(chatSlide, 1),
            offset,
          ),
          hold,
        );
    return {
      sceneStyle: {
        opacity: NativeAnimated.add(NativeAnimated.multiply(fade, free), hold),
        transform: [
          {
            translateX: NativeAnimated.add(
              NativeAnimated.multiply(shift, free),
              slide,
            ),
          },
        ],
      },
    };
  };
}

// renders the tab bar and handles tab presses
function BottomNavbar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  profilePicture,
  unread,
}) {
  const { colors, dark } = useTheme();
  const { buildHref } = useLinkBuilder();
  const { direction } = useLocale();
  const { index, routes } = state;
  const tabCount = routes.length;
  const barWidth = useSharedValue(0);
  const activeIndex = useSharedValue(index);
  const [failedPicture, setFailedPicture] = useState(null);

  useEffect(() => {
    activeIndex.set(
      withTiming(index, {
        duration: 260,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [activeIndex, index]);

  const bubbleStyle = useAnimatedStyle(() => {
    const width = barWidth.get();
    const tabWidth = width / tabCount;
    const offset = (activeIndex.get() + 0.5) * tabWidth - BUBBLE_SIZE / 2;
    return {
      opacity: width > 0 ? 1 : 0,
      transform: [{ translateX: direction === "rtl" ? -offset : offset }],
    };
  });

  return (
    <View
      style={{
        paddingLeft: insets.left + BAR_GAP,
        paddingRight: insets.right + BAR_GAP,
        paddingBottom: Math.max(insets.bottom + 8, BAR_GAP),
      }}
    >
      <View
        role="tablist"
        style={[
          styles.tabBar,
          {
            backgroundColor: dark
              ? "#4B472BD9"
              : `${colors.secondaryContainer}D9`,
            borderColor: colors.outlineVariant,
          },
        ]}
      >
        <View
          style={[styles.tabRow, { direction }]}
          onLayout={(event) => barWidth.set(event.nativeEvent.layout.width)}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.bubble,
              { backgroundColor: colors.primaryContainer },
              bubbleStyle,
            ]}
          />
          {routes.map((route, routeIndex) => {
            const { options } = descriptors[route.key];
            const Icon = TAB_ICONS[route.name];
            const focused = routeIndex === index;
            const isProfile = route.name === "profile";
            const unreadCount = unread[route.name] || 0;
            const showPhoto =
              isProfile && profilePicture && profilePicture !== failedPicture;
            const icon = (
              <Icon
                size={isProfile ? 17 : 22}
                color={
                  focused ? colors.onPrimaryContainer : colors.onSurfaceVariant
                }
              />
            );

            return (
              <PlatformPressable
                key={route.key}
                pressColor="transparent"
                pressOpacity={1}
                href={buildHref(route.name, route.params)}
                role="tab"
                aria-selected={focused}
                accessibilityLabel={
                  unreadCount
                    ? `${options.title}, ${unreadCount} unread`
                    : options.title
                }
                style={styles.tab}
                onPress={() => {
                  const event = emitter.emit({
                    type: "tabPress",
                    target: route.key,
                    canPreventDefault: true,
                  });

                  if (!focused && !event.defaultPrevented) {
                    playNavigationHaptic("tab");
                    navigateToTab(route.key);
                  }
                }}
                onLongPress={() =>
                  emitter.emit({ type: "tabLongPress", target: route.key })
                }
              >
                {showPhoto ? (
                  <Image
                    source={{ uri: profilePicture }}
                    style={styles.tabAvatar}
                    onError={() => setFailedPicture(profilePicture)}
                  />
                ) : isProfile ? (
                  <View
                    style={[
                      styles.tabAvatar,
                      styles.avatarFallback,
                      { backgroundColor: colors.surfaceVariant },
                    ]}
                  >
                    {icon}
                  </View>
                ) : (
                  <View>
                    {icon}
                    {unreadCount > 0 && (
                      <Badge style={styles.badge} size={16}>
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </Badge>
                    )}
                  </View>
                )}
              </PlatformPressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

// tabs navigation layout
export default function TabsLayout() {
  const { colors } = useTheme();
  const { direction } = useLocale();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const { profile } = useEditableProfile({ watchPhoto: true });
  const hideTabBar = pathname.startsWith("/chats/");
  const onChatsTab = pathname === "/chats" || hideTabBar;
  // the slide's holds stay in place until the chats tab has been left
  useEffect(() => {
    if (!onChatsTab) releaseTabHolds();
  }, [onChatsTab]);
  const [unread, setUnread] = useState({});
  // refreshes unread badges from the server
  const loadUnread = useCallback(async (signal) => {
    try {
      const { unreadChats, unreadAnnouncements } =
        await fetchUnreadCounts(signal);
      if (!signal.aborted)
        setUnread({ chats: unreadChats, announcements: unreadAnnouncements });
    } catch (error) {
      if (!signal.aborted)
        console.warn("Unable to refresh unread counts:", error.message);
    }
  }, []);
  useNotificationRefresh(loadUnread, { includeChats: true });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) =>
          hideTabBar ? null : (
            <BottomNavbar
              {...props}
              profilePicture={profile?.profilePicture}
              unread={unread}
            />
          )
        }
        screenOptions={({ route }) => ({
          animation: "shift",
          ...(isNotificationSliding()
            ? { transitionSpec: SLIDE_HOLD_SPEC }
            : {}),
          sceneStyleInterpolator: tabSceneInterpolator(
            route.name,
            direction === "rtl" ? -width : width,
          ),
          sceneStyle: { backgroundColor: colors.background },
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.onSurface,
          headerShown: false,
        })}
      >
        <Tabs.Screen name="chats" options={{ title: "Chats" }} />
        <Tabs.Screen
          name="announcements"
          options={{ title: "Announcements", headerShown: true }}
        />
        <Tabs.Screen name="contacts" options={{ title: "Contacts" }} />
        <Tabs.Screen name="settings" options={{ title: "Settings" }} />
        <Tabs.Screen name="profile" options={{ title: "Profile" }} />
      </Tabs>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    height: BAR_HEIGHT,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BAR_HEIGHT / 2,
    marginTop: 6,
    overflow: "hidden",
  },
  tabRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  tab: {
    flex: 1,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  tabAvatar: { width: 28, height: 28, borderRadius: 14 },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -6, end: -12, fontWeight: "700" },
  bubble: {
    position: "absolute",
    start: 0,
    top: (BAR_HEIGHT - BUBBLE_SIZE) / 2 - StyleSheet.hairlineWidth,
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
  },
});