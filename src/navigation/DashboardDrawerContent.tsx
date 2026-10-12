import {
  DrawerContentScrollView,
  useDrawerProgress,
  type DrawerContentComponentProps,
} from "@react-navigation/drawer";
import React, { useEffect, useMemo, useState } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { localizedNavLabel } from "../i18n/navLabels";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { NetqwixLogo } from "../components/brand/NetqwixLogo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, radii, space, typography, useThemeColors } from "../theme";
import { useAuth } from "../features/auth/context/AuthContext";
import { useGuestMode } from "../features/auth/hooks/useGuestMode";
import { useRequireAuth } from "../features/auth/hooks/useRequireAuth";
import type { MainTabParamList } from "./types";
import type { NavigatorScreenParams } from "@react-navigation/native";
import { navMatrixFor, type NavMatrixEntry } from "./navMatrix";
import { getActiveNavState, isNavEntryActive } from "./activeNavState";
import { fetchStorageInfo } from "../features/home/api/homeApi";
import { canAccessPracticeTools } from "../lib/locker/toolsPack";
import { AccountType } from "../constants/accountType";
import { Icon, ProfileAvatar } from "@/components/ui";

/** Wordmark uses full drawer width minus horizontal padding (drawer is 300px). */
const DRAWER_LOGO_HORIZONTAL_PAD = space.md;
const DRAWER_LOGO_MAX_WIDTH = layout.drawerWidth - DRAWER_LOGO_HORIZONTAL_PAD * 2;
const DRAWER_LOGO_HEIGHT = 80;
/** Cap status-bar inset so the drawer header does not sit too low on notched iPhones. */
const DRAWER_TOP_INSET_CAP = 14;

export function DashboardDrawerContent(props: DrawerContentComponentProps) {
  const { t  } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isGuest = useGuestMode();
  const { accountType, user } = useAuth();
  const displayName = String((user as Record<string, unknown> | null)?.fullname ?? "");
  const displayEmail = String((user as Record<string, unknown> | null)?.email ?? "");
  const { openAuth } = useRequireAuth();
  const [allowPracticeTools, setAllowPracticeTools] = useState(true);
  const [allowSessionRecording, setAllowSessionRecording] = useState(true);

  useEffect(() => {
    void fetchStorageInfo()
      .then((info) => {
        setAllowSessionRecording(info.recordingEnabled === true);
        if (accountType === AccountType.TRAINER) {
          setAllowPracticeTools(
            canAccessPracticeTools(
              (info.entitlements as { toolsPack?: string } | undefined)?.toolsPack
            )
          );
        }
      })
      .catch(() => {
        setAllowSessionRecording(true);
        setAllowPracticeTools(true);
      });
  }, [accountType]);

  const drawerEntries = useMemo(
    () =>
      navMatrixFor("drawer", accountType, undefined, {
        guest: isGuest,
        allowPracticeTools,
        allowSessionRecording,
      }),
    [accountType, isGuest, allowPracticeTools, allowSessionRecording]
  );

  const activeNav = useMemo(
    () => getActiveNavState(props.state),
    [props.state]
  );

  const close = () => props.navigation.closeDrawer();

  const goTab = (tab: keyof MainTabParamList) => {
    props.navigation.navigate(
      "Tabs",
      { screen: tab } as NavigatorScreenParams<MainTabParamList>
    );
    close();
  };

  const goEntry = (entry: NavMatrixEntry) => {
    const { target } = entry;
    if (target.kind === "tab") {
      if (target.tab === "Home") {
        props.navigation.navigate("Tabs", {
          screen: "Home",
          params: { screen: "DashboardHome" },
        } as NavigatorScreenParams<MainTabParamList>);
      } else {
        goTab(target.tab);
      }
      return;
    }
    if (target.kind === "feature") {
      props.navigation.navigate("Tabs", {
        screen: "Home",
        params: {
          screen: "DashboardFeature",
          params: { featureId: target.featureId },
        },
      } as NavigatorScreenParams<MainTabParamList>);
    } else if (target.kind === "shell") {
      props.navigation.navigate("Tabs", {
        screen: "Home",
        params: {
          screen: "ShellSurface",
          params: { surfaceId: target.surfaceId },
        },
      } as NavigatorScreenParams<MainTabParamList>);
    }
    close();
  };

  const progress = useDrawerProgress();
  const panelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.85, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(progress.value, [0, 1], [-18, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  return (
    <Animated.View style={[styles.scroll, panelStyle, { backgroundColor: colors.background }]}>
    <DrawerContentScrollView
      {...props}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: Math.min(insets.top, DRAWER_TOP_INSET_CAP) + space.xs,
          paddingBottom: insets.bottom + space.sm,
        },
      ]}
      style={[styles.scroll, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.brandBlock,
          {
            borderBottomColor: colors.border,
            backgroundColor: colors.drawerHeader,
          },
        ]}
      >
        <View
          style={[
            styles.brandLogoFrame,
            { backgroundColor: "transparent" },
          ]}
        >
          <NetqwixLogo
            variant="wordmark"
            fullWidth
            maxWidth={DRAWER_LOGO_MAX_WIDTH}
            height={DRAWER_LOGO_HEIGHT}
            compact
            align="center"
          />
        </View>
      </View>

      {!isGuest ? (
        <Pressable
          testID="drawer-profile"
          onPress={() => goTab("Account")}
          accessibilityRole="button"
          accessibilityLabel={t("tabs.account", { defaultValue: "Account" })}
          style={({ pressed }) => [
            styles.profileCard,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            pressed && styles.rowPressed,
          ]}
        >
          <ProfileAvatar user={user as Record<string, unknown> | null} name={displayName} size={44} />
          <View style={styles.profileText}>
            <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
              {displayName || t("account.you", { defaultValue: "You" })}
            </Text>
            <Text style={[styles.profileSub, { color: colors.textMuted }]} numberOfLines={1}>
              {displayEmail || t("account.viewAccount", { defaultValue: "View account" })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}

      <View style={styles.menuList}>
      {drawerEntries.map((entry) => {
        const active = isNavEntryActive(entry, activeNav);
        return (
          <Pressable
            key={entry.id}
            style={({ pressed }) => [
              styles.row,
              active && { backgroundColor: colors.sidebarActiveBg },
              pressed && !active && styles.rowPressed,
            ]}
            onPress={() => goEntry(entry)}
          >
            <View
              style={[
                styles.iconWrap,
                active && { backgroundColor: `${colors.sidebarActive}18` },
              ]}
            >
              <Icon
                name={entry.icon}
                size={22}
                color={active ? colors.sidebarActive : colors.textSecondary}
              />
            </View>
            <Text
              style={[
                styles.rowLabel,
                { color: active ? colors.sidebarActive : colors.text },
                active && styles.rowLabelActive,
              ]}
            >
              {localizedNavLabel(t, entry)}
            </Text>
          </Pressable>
        );
      })}
      </View>

      <View style={styles.spacer} />

      {isGuest ? (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => {
            openAuth("Login");
            close();
          }}
        >
          <View style={styles.iconWrap}>
            <Icon name="log-in-outline" size={22} color={colors.brandAccent} />
          </View>
          <Text style={[styles.rowLabel, { color: colors.brandAccent }]}>{t("auth.signIn")}</Text>
        </Pressable>
      ) : null}
    </DrawerContentScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  brandBlock: {
    paddingHorizontal: DRAWER_LOGO_HORIZONTAL_PAD,
    paddingTop: space.sm,
    paddingBottom: space.md,
    marginBottom: space.xs,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandLogoFrame: {
    width: "100%",
    maxWidth: DRAWER_LOGO_MAX_WIDTH,
    alignItems: "center",
    justifyContent: "center",
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginHorizontal: space.sm,
    marginTop: space.xs,
    padding: space.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  profileText: { flex: 1 },
  profileName: { ...typography.titleSm },
  profileSub: { ...typography.caption },
  menuList: {
    marginTop: space.xs,
    paddingTop: 0,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    marginHorizontal: space.sm,
    borderRadius: radii.md,
    gap: space.md,
  },
  rowPressed: { opacity: 0.75 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { ...typography.bodyMd, flex: 1 },
  rowLabelActive: { fontWeight: "700" },
  spacer: { flex: 1, minHeight: space.lg },
});
