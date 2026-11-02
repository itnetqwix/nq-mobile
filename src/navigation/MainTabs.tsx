import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import React from "react";
import { ChatsScreen } from "../features/chats/screens/ChatsScreen";
import { GuestTabGateScreen } from "../features/auth/screens/GuestTabGateScreen";
import { useGuestMode } from "../features/auth/hooks/useGuestMode";
import { useAuth } from "../features/auth/context/AuthContext";
import { AccountType } from "../constants/accountType";
import { ScheduleScreen } from "../features/schedule/screens/ScheduleScreen";
import { BookExpertScreen } from "../features/bookexpert/screens/BookExpertScreen";
import { SoftGateLockedScreen } from "../features/verification/softGate/SoftGateLockedScreen";
import { useTrainerSoftGate } from "../features/verification/softGate/TrainerSoftGateContext";
import { useThemeColors } from "../theme";
import { AnimatedTabIcon, AnimatedTabLabel, AnimatedCalendarTabIcon } from "./AnimatedTabIcon";
import { resolveTraineeTimeZone } from "../lib/user/resolveTraineeTimeZone";
import { AppScreenHeader } from "./AppScreenHeader";
import { FloatingTabBar } from "./FloatingTabBar";
import { HapticTabBarButton } from "./HapticTabBarButton";
import { TabBarScrollProvider } from "./TabBarScrollContext";
import { HomeNavigator } from "./HomeNavigator";
import { CaptureNavigator } from "./CaptureNavigator";
import { TabSwipeShell } from "./TabSwipeShell";
import { TabBarSceneInset } from "./TabBarSceneInset";
import i18n from "../i18n";
import type { MainTabParamList } from "./types";
import {
  homeStackIndexFromTabState,
  navigateHomeDashboard,
} from "./navigateHomeDashboard";

const Tab = createBottomTabNavigator<MainTabParamList>();

function tabHeaderOptions(title: string) {
  return {
    headerShown: true as const,
    title,
    header: (props: React.ComponentProps<typeof AppScreenHeader>) => (
      <AppScreenHeader {...props} />
    ),
    headerShadowVisible: false,
    headerBackVisible: false,
  };
}

function tabIcon(name: React.ComponentProps<typeof AnimatedTabIcon>["name"]) {
  return ({ color, size, focused }: { color: string; size: number; focused: boolean }) => (
    <AnimatedTabIcon name={name} color={color} size={size} focused={focused} />
  );
}

function tabLabel(label: string) {
  return ({ color, focused }: { color: string; focused: boolean }) => (
    <AnimatedTabLabel label={label} color={color} focused={focused} />
  );
}

export function MainTabs() {
  const c = useThemeColors();
  const isGuest = useGuestMode();
  const { accountType, user } = useAuth();
  const { softGate } = useTrainerSoftGate();
  const showBookNowTab = accountType !== AccountType.TRAINER;
  const traineeTimeZone = resolveTraineeTimeZone(user ?? undefined);

  return (
    <TabBarScrollProvider>
    <Tab.Navigator
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        tabBarActiveTintColor: c.tabBarActive,
        tabBarInactiveTintColor: c.tabBarInactive,
        // Visual styling is handled by the fixed `FloatingTabBar`.
        tabBarStyle: { backgroundColor: "transparent", borderTopWidth: 0 },
        tabBarLabelStyle: {
          fontWeight: "600",
          fontSize: 11,
        },
        tabBarHideOnKeyboard: true,
        animation: "fade",
        tabBarButton: (props) => <HapticTabBarButton {...props} />,
      }}
    >
      <Tab.Screen
        name="Home"
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            const state = navigation.getState();
            const onHomeTab = state.routes[state.index]?.name === "Home";
            if (onHomeTab && homeStackIndexFromTabState(state) > 0) {
              e.preventDefault();
              navigateHomeDashboard(navigation);
            }
          },
        })}
        options={{
          title: i18n.t("tabs.home"),
          tabBarIcon: tabIcon("home-outline"),
          tabBarLabel: tabLabel(i18n.t("tabs.home")),
          headerShown: false,
        }}
      >
        {() => (
          <TabSwipeShell tabIndex={0}>
            <HomeNavigator />
          </TabSwipeShell>
        )}
      </Tab.Screen>
      <Tab.Screen
        name="Schedule"
        options={{
          ...tabHeaderOptions(i18n.t("tabs.sessions")),
          tabBarIcon: tabIcon("time-outline"),
          tabBarLabel: tabLabel(i18n.t("tabs.sessions")),
        }}
      >
        {(props) => (
          <TabSwipeShell tabIndex={1}>
            {softGate ? (
              <SoftGateLockedScreen title={i18n.t("softGate.sessionsTitle", { defaultValue: "Sessions" })} subtitle={i18n.t("softGate.subtitle", { defaultValue: "Unlocks when your profile is confirmed." })} />
            ) : isGuest ? (
              <GuestTabGateScreen
                icon="time-outline"
                titleKey="guest.sessionsTitle"
                bodyKey="guest.sessionsBody"
              />
            ) : (
              <ScheduleScreen {...props} />
            )}
          </TabSwipeShell>
        )}
      </Tab.Screen>
      <Tab.Screen
        name="Chats"
        options={{
          ...tabHeaderOptions(i18n.t("tabs.chats")),
          tabBarIcon: tabIcon("chatbubbles-outline"),
          tabBarLabel: tabLabel(i18n.t("tabs.chats")),
        }}
      >
        {(props) => (
          <TabSwipeShell tabIndex={2}>
            {softGate ? (
              <SoftGateLockedScreen title={i18n.t("softGate.chatsTitle", { defaultValue: "Chats" })} subtitle={i18n.t("softGate.subtitle", { defaultValue: "Unlocks when your profile is confirmed." })} />
            ) : isGuest ? (
              <GuestTabGateScreen
                icon="chatbubbles-outline"
                titleKey="guest.chatsTitle"
                bodyKey="guest.chatsBody"
              />
            ) : (
              <ChatsScreen {...props} />
            )}
          </TabSwipeShell>
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Account"
        options={{
          ...tabHeaderOptions(i18n.t("tabs.account", { defaultValue: "Account" })),
          // Signed-in users get the Account stack (its own header); guests get the sign-in gate under the tab header.
          headerShown: isGuest,
          tabBarIcon: tabIcon("person-outline"),
          tabBarLabel: tabLabel(i18n.t("tabs.account", { defaultValue: "Account" })),
        }}
      >
        {() => (
          <TabSwipeShell tabIndex={3}>
            {isGuest ? (
              <GuestTabGateScreen
                icon="person-outline"
                titleKey="guest.accountTitle"
                bodyKey="guest.accountBody"
              />
            ) : (
              <HomeNavigator variant="account" />
            )}
          </TabSwipeShell>
        )}
      </Tab.Screen>

      {showBookNowTab ? (
        <Tab.Screen
          name="BookNow"
          options={{
            ...tabHeaderOptions(i18n.t("tabs.bookNow", { defaultValue: "Book now" })),
            tabBarIcon: ({ color, size, focused }) => (
              <AnimatedCalendarTabIcon
                color={color}
                size={size}
                focused={focused}
                timeZone={traineeTimeZone}
              />
            ),
            tabBarLabel: tabLabel(i18n.t("tabs.bookNow", { defaultValue: "Book now" })),
            // Reachable (navigate("BookNow")) but not in the bar: Home owns discovery now.
            tabBarButton: () => null,
            tabBarItemStyle: { display: "none" },
          }}
        >
          {() => (
            <TabSwipeShell tabIndex={4}>
              <BookExpertScreen />
            </TabSwipeShell>
          )}
        </Tab.Screen>
      ) : null}

      <Tab.Screen
        name="Capture"
        options={{
          headerShown: false,
          tabBarIcon: tabIcon("videocam-outline"),
          tabBarLabel: tabLabel(i18n.t("tabs.capture", { defaultValue: "Capture" })),
          // Reachable from Account / Home shortcuts; the bar shows Home, Sessions, Chats, Account.
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
        }}
      >
        {() => (
          <TabBarSceneInset>
            {softGate ? (
              <SoftGateLockedScreen title={i18n.t("softGate.captureTitle", { defaultValue: "Capture" })} subtitle={i18n.t("softGate.subtitle", { defaultValue: "Unlocks when your profile is confirmed." })} />
            ) : (
              <CaptureNavigator />
            )}
          </TabBarSceneInset>
        )}
      </Tab.Screen>
    </Tab.Navigator>
    </TabBarScrollProvider>
  );
}
