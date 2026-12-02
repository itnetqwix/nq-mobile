import {
  DrawerContentScrollView,
  useDrawerProgress,
  type DrawerContentComponentProps,
} from "@react-navigation/drawer";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Icon, ProfileAvatar } from "@/components/ui";
import { NetqwixLogo } from "../components/brand/NetqwixLogo";
import { AccountType } from "../constants/accountType";
import { useAuth } from "../features/auth/context/AuthContext";
import { useGuestMode } from "../features/auth/hooks/useGuestMode";
import { useRequireAuth } from "../features/auth/hooks/useRequireAuth";
import { openZizzyStack } from "../features/ai/ZizzyHost";
import { fetchStorageInfo } from "../features/home/api/homeApi";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { localizedNavLabel } from "../i18n/navLabels";
import { useReduceMotion } from "../lib/a11y/useReduceMotion";
import { haptics } from "../lib/haptics";
import {
  layout,
  radii,
  space,
  typography,
  useThemeColors,
} from "../theme";
import { getActiveNavState, isNavEntryActive } from "./activeNavState";
import { navMatrixFor, type NavMatrixEntry } from "./navMatrix";
import type { MainTabParamList } from "./types";
import type { NavigatorScreenParams } from "@react-navigation/native";
import { navigateHomeDashboard } from "./navigateHomeDashboard";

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
  const styles = rowStyles;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.row,
        active && { backgroundColor: colors.sidebarActiveBg },
        pressed && !active && { backgroundColor: colors.surfaceMuted },
      ]}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
    >
      <View
        style={[
          styles.iconWell,
          { backgroundColor: active ? colors.sidebarActiveBg : colors.brandSubtle },
        ]}
      >
        <Icon
          name={icon}
          size={20}
          strokeWidth={2}
          color={active ? colors.sidebarActive : colors.brandNavy}
        />
      </View>
      <Text
        style={[
          styles.label,
          { color: active ? colors.sidebarActive : colors.text },
          active && typography.bodyMdStrong,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function DashboardDrawerContent(props: DrawerContentComponentProps) {
  const { t } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isGuest = useGuestMode();
  const { accountType, user, signOut } = useAuth();
  const { openAuth } = useRequireAuth();
  const reduceMotion = useReduceMotion();
  const progress = useDrawerProgress();
  const [allowSessionRecording, setAllowSessionRecording] = useState(true);
  const displayName = String((user as Record<string, unknown> | null)?.fullname ?? "");
  const panelStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion
      ? 1
      : interpolate(progress.value, [0, 1], [0.92, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateX: reduceMotion
          ? 0
          : interpolate(progress.value, [0, 1], [-10, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  useEffect(() => {
    void fetchStorageInfo()
      .then((info) => {
        setAllowSessionRecording(info.recordingEnabled === true);
      })
      .catch(() => {
        setAllowSessionRecording(true);
      });
  }, []);

  const drawerEntries = useMemo(
    () =>
      navMatrixFor("drawer", accountType, undefined, {
        guest: isGuest,
        allowSessionRecording,
      }),
    [accountType, isGuest, allowSessionRecording]
  );

  const helpEntries = useMemo(
    () => drawerEntries.filter((e) => e.drawerSection === "help"),
    [drawerEntries]
  );

  const drawerSections = useMemo(() => {
    const defs = [
      { key: "main", label: "" },
      { key: "content", label: t("account.sectionMine", { defaultValue: "My content" }) },
      { key: "expert", label: t("account.sectionExpert", { defaultValue: "Expert tools" }) },
    ] as const;
    return defs
      .map((d) => ({
        ...d,
        entries: drawerEntries.filter((e) => (e.drawerSection ?? "main") === d.key),
      }))
      .filter((d) => d.entries.length > 0 || (d.key === "content" && !isGuest));
  }, [drawerEntries, isGuest, t]);

  const activeNav = useMemo(() => getActiveNavState(props.state), [props.state]);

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
        navigateHomeDashboard(props.navigation);
        close();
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

  const confirmSignOut = () => {
    haptics.tap();
    Alert.alert(t("auth.signOut"), t("auth.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("auth.signOut"),
        style: "destructive",
        onPress: () => {
          close();
          void signOut();
        },
      },
    ]);
  };

  const roleLabel =
    accountType === AccountType.TRAINER
      ? t("account.roleExpert", { defaultValue: "Expert" })
      : t("account.roleEnthusiast", { defaultValue: "Enthusiast" });

  return (
    <Animated.View style={[styles.root, panelStyle, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + space.sm,
            backgroundColor: colors.background,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <NetqwixLogo
          variant="header"
          compact
          align="start"
          maxWidth={236}
          height={64}
        />

        {isGuest ? (
          <Button
            label={t("auth.signIn")}
            size="sm"
            onPress={() => {
              openAuth("Login");
              close();
            }}
          />
        ) : (
          <Pressable
            testID="drawer-profile"
            onPress={() => {
              haptics.press();
              goTab("Account");
            }}
            accessibilityRole="button"
            accessibilityLabel={t("tabs.account", { defaultValue: "Account" })}
            style={({ pressed }) => [styles.identity, pressed && { opacity: 0.8 }]}
          >
            <ProfileAvatar
              user={user as Record<string, unknown> | null}
              name={displayName}
              size={52}
            />
            <View style={styles.identityText}>
              <Text style={[styles.identityName, { color: colors.text }]} numberOfLines={1}>
                {displayName || t("account.you", { defaultValue: "You" })}
              </Text>
              <Text style={[styles.identityMeta, { color: colors.textMuted }]} numberOfLines={1}>
                {roleLabel}
              </Text>
            </View>
            <Icon name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      <DrawerContentScrollView
        {...props}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + space.lg },
        ]}
      >
        {isGuest ? null : (
          <View style={styles.sectionFirst}>
            <View style={styles.menuList}>
              <DrawerRow
                icon="sparkles-outline"
                label={t("ai.askZizzy", { defaultValue: "Ask Zizzy" })}
                active={false}
                onPress={() => {
                  close();
                  openZizzyStack();
                }}
              />
            </View>
          </View>
        )}

        {drawerSections.map((section, index) => (
          <View
            key={section.key}
            style={index === 0 ? styles.sectionFirst : styles.section}
          >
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
              {(section.key === "content" || (isGuest && section.key === "main"))
                ? helpEntries.map((entry) => (
                    <DrawerRow
                      key={entry.id}
                      icon={entry.icon}
                      label={localizedNavLabel(t, entry)}
                      active={isNavEntryActive(entry, activeNav)}
                      onPress={() => goEntry(entry)}
                    />
                  ))
                : null}
            </View>
          </View>
        ))}
      </DrawerContentScrollView>

      {isGuest ? null : (
        <View
          style={[
            styles.footer,
            {
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, space.md),
            },
          ]}
        >
          <Pressable
            testID="drawer-sign-out"
            accessibilityRole="button"
            accessibilityLabel={t("auth.signOut")}
            onPress={confirmSignOut}
            style={({ pressed }) => [
              styles.signOut,
              { borderColor: colors.danger, backgroundColor: pressed ? colors.dangerSubtle : "transparent" },
            ]}
          >
            <Icon name="log-out-outline" size={20} color={colors.danger} />
            <Text style={[styles.signOutLabel, { color: colors.danger }]}>
              {t("auth.signOut")}
            </Text>
          </Pressable>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: space.md,
    paddingBottom: space.smd,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: space.smd,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: layout.minTapTarget,
    paddingVertical: space.xs,
  },
  identityText: { flex: 1, minWidth: 0, gap: 2 },
  identityName: { ...typography.titleSm },
  identityMeta: { ...typography.caption },
  scroll: { flex: 1, backgroundColor: "transparent" },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: space.sm,
    paddingTop: space.sm,
  },
  section: { marginTop: space.lg },
  sectionFirst: { marginTop: space.sm },
  sectionLabel: {
    ...typography.overline,
    paddingHorizontal: space.smd,
    marginBottom: space.sm,
  },
  menuList: { gap: space.xs },
  footer: {
    paddingHorizontal: space.md,
    paddingTop: space.smd,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    minHeight: layout.minTapTarget,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  signOutLabel: { ...typography.subtitle },
});

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: layout.minTapTarget,
    paddingVertical: 10,
    paddingHorizontal: space.smd,
    borderRadius: radii.md,
    gap: space.smd,
  },
  iconWell: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    ...typography.subtitle,
    flex: 1,
  },
});
