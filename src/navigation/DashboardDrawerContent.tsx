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
const DRAWER_LOGO_HEIGHT = 56;

function DrawerRow({
  icon,
  label,
  active,
  onPress,
}: {
  icon: NavMatrixEntry["icon"];
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.row,
        active && { backgroundColor: colors.sidebarActiveBg },
        pressed && !active && styles.rowPressed,
      ]}
      onPress={onPress}
    >
      <View style={[styles.activeBar, { backgroundColor: active ? colors.sidebarActive : "transparent" }]} />
      <Icon name={icon} size={22} color={active ? colors.sidebarActive : colors.textSecondary} />
      <Text
        style={[
          styles.rowLabel,
          { color: active ? colors.sidebarActive : colors.text },
          active && styles.rowLabelActive,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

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

  const drawerSections = useMemo(() => {
    const defs = [
      { key: "main", label: "" },
      { key: "content", label: t("account.sectionMine", { defaultValue: "My content" }).toUpperCase() },
      { key: "expert", label: t("account.sectionExpert", { defaultValue: "Expert tools" }).toUpperCase() },
      { key: "help", label: "" },
    ] as const;
    return defs
      .map((d) => ({
        ...d,
        entries: drawerEntries.filter((e) => (e.drawerSection ?? "main") === d.key),
      }))
      .filter((d) => d.entries.length > 0 || (d.key === "content" && !isGuest));
  }, [drawerEntries, isGuest, t]);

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
          paddingTop: insets.top + space.xs,
          paddingBottom: insets.bottom + space.sm,
        },
      ]}
      style={[styles.scroll, { backgroundColor: colors.background }]}
    >
      <View style={[styles.brandBlock, { borderBottomColor: colors.border }]}>
        <NetqwixLogo
          variant="wordmark"
          fullWidth
          maxWidth={DRAWER_LOGO_MAX_WIDTH}
          height={DRAWER_LOGO_HEIGHT}
          compact
          align="center"
        />
      </View>

      {drawerSections.map((section) => (
        <View key={section.key}>
          {section.label ? (
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>{section.label}</Text>
          ) : null}
          <View style={styles.menuList}>
            {section.entries.map((entry) => {
              const active = isNavEntryActive(entry, activeNav);
              return (
                <DrawerRow
                  key={entry.id}
                  icon={entry.icon}
                  label={localizedNavLabel(t, entry)}
                  active={active}
                  onPress={() => goEntry(entry)}
                />
              );
            })}
            {section.key === "content" && !isGuest ? (
              <DrawerRow
                icon="videocam-outline"
                label={t("account.capture", { defaultValue: "Record a clip" })}
                active={false}
                onPress={() => goTab("Capture")}
              />
            ) : null}
          </View>
        </View>
      ))}

      <View style={styles.spacer} />

      {isGuest ? (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => {
            openAuth("Login");
            close();
          }}
        >
          <View style={styles.activeBar} />
          <Icon name="log-in-outline" size={22} color={colors.brandAccent} />
          <Text style={[styles.rowLabel, { color: colors.brandAccent }]}>{t("auth.signIn")}</Text>
        </Pressable>
      ) : null}

      {!isGuest ? (
        <Pressable
          testID="drawer-profile"
          onPress={() => goTab("Account")}
          accessibilityRole="button"
          accessibilityLabel={t("tabs.account", { defaultValue: "Account" })}
          style={({ pressed }) => [
            styles.userCard,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            pressed && styles.rowPressed,
          ]}
        >
          <ProfileAvatar user={user as Record<string, unknown> | null} name={displayName} size={48} />
          <View style={styles.profileText}>
            <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
              {displayName || t("account.you", { defaultValue: "You" })}
            </Text>
            <Text style={[styles.profileSub, { color: colors.textMuted }]} numberOfLines={1}>
              {displayEmail || t("account.viewAccount", { defaultValue: "View account" })}
            </Text>
            <View style={[styles.roleChip, { backgroundColor: colors.sidebarActiveBg }]}>
              <Text style={[styles.roleChipText, { color: colors.sidebarActive }]}>
                {accountType === AccountType.TRAINER
                  ? t("account.roleExpert", { defaultValue: "Expert" })
                  : t("account.roleEnthusiast", { defaultValue: "Enthusiast" })}
              </Text>
            </View>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.textMuted} />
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
    alignItems: "center",
    paddingHorizontal: DRAWER_LOGO_HORIZONTAL_PAD,
    paddingBottom: space.sm,
    marginBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginHorizontal: space.sm,
    marginTop: space.sm,
    padding: space.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    marginBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  profileText: { flex: 1, gap: 2 },
  profileName: { ...typography.titleSm },
  profileSub: { ...typography.caption },
  roleChip: {
    alignSelf: "flex-start",
    marginTop: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radii.md,
  },
  roleChipText: { ...typography.caption, fontWeight: "700" },
  sectionLabel: {
    ...typography.caption,
    fontWeight: "700",
    letterSpacing: 1,
    paddingHorizontal: space.md,
    marginTop: space.sm,
    marginBottom: space.xs,
  },
  menuList: { paddingHorizontal: space.sm, gap: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: space.sm + 2,
    paddingRight: space.md,
    borderRadius: radii.md,
    gap: space.md,
    overflow: "hidden",
  },
  rowPressed: { opacity: 0.75 },
  activeBar: { width: 4, alignSelf: "stretch", borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  rowLabel: { ...typography.bodyMd, flex: 1 },
  rowLabelActive: { fontWeight: "700" },
  footer: { alignItems: "center", paddingVertical: space.md, opacity: 0.7 },
  spacer: { flex: 1, minHeight: space.lg },
});
