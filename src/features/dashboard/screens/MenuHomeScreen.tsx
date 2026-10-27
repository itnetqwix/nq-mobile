import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { localizedNavLabel } from "../../../i18n/navLabels";
import {
  Avatar,
  Card,
  ListRow,
  Pill,
  ScreenContainer,
} from "../../../components/ui";
import {
  navMatrixFor,
  type NavMatrixEntry,
} from "../../../navigation/navMatrix";
import type { MenuStackParamList } from "../../../navigation/types";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { canAccessPracticeTools } from "../../../lib/locker/toolsPack";
import { AccountType } from "../../../constants/accountType";
import { Icon } from "@/components/ui";
import { PlanNudgeCard } from "../../plans/components/PlanNudgeCard";
import { PlanSummaryCard } from "../../plans/components/PlanSummaryCard";

/**
 * "More" surface — the second source of truth alongside the drawer. Both
 * surfaces are driven by `navMatrix.ts` so a destination NEVER appears twice
 * with two different targets again.
 */
export function MenuHomeScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const { user, accountType, signOut } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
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

  const name =
    (user?.fullname as string) ||
    (user?.fullName as string) ||
    (user?.name as string) ||
    (user?.email as string) ||
    t("menu.member");

  const dashboardEntries = useMemo(
    () =>
      navMatrixFor("more", accountType, "dashboard", {
        allowPracticeTools,
        allowSessionRecording,
      }),
    [accountType, allowPracticeTools, allowSessionRecording]
  );
  const toolEntries = useMemo(
    () =>
      navMatrixFor("more", accountType, "tools", {
        allowPracticeTools,
        allowSessionRecording,
      }),
    [accountType, allowPracticeTools, allowSessionRecording]
  );

  const goEntry = useCallback(
    (entry: NavMatrixEntry) => {
      const { target } = entry;
      if (target.kind === "feature") {
        navigation.navigate("DashboardFeature", { featureId: target.featureId });
      } else if (target.kind === "shell") {
        navigation.navigate("ShellSurface", { surfaceId: target.surfaceId });
      }
    },
    [navigation]
  );

  const handleLogout = () => {
    Alert.alert(t("auth.signOut"), t("auth.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("auth.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  };

  const openSettings = () =>
    navigation.navigate("ShellSurface", { surfaceId: "settings" });

  return (
    <ScreenContainer scroll padding="md" background={c.surface}>
      <Card variant="outlined" padding="md" style={styles.profileCard}>
        <Avatar name={name} size="lg" user={user as Record<string, unknown>} />
        <View style={styles.profileInfo}>
          <Text style={[typography.titleSm, { color: c.text }]} numberOfLines={1}>
            {name}
          </Text>
          <Pill label={accountType ?? t("menu.member")} tone="brand" style={styles.rolePill} />
        </View>
        <Pressable
          onPress={openSettings}
          style={({ pressed }) => [
            styles.settingsBtn,
            pressed && { transform: [{ scale: 0.92 }], opacity: 0.85 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("menu.openSettings")}
          hitSlop={8}
        >
          <Icon name="settings-outline" size={22} color={c.textMuted} />
        </Pressable>
      </Card>

      <PlanNudgeCard surface="menu" />
      <PlanSummaryCard index={1} />

      {dashboardEntries.length > 0 && (
        <Card variant="outlined" padding={0} style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>{t("menu.dashboard")}</Text>
          {dashboardEntries.map((entry, idx) => (
            <View
              key={entry.id}
              style={idx > 0 ? styles.rowDivider : undefined}
            >
              <ListRow
                icon={entry.icon}
                title={localizedNavLabel(t, entry)}
                onPress={() => goEntry(entry)}
              />
            </View>
          ))}
        </Card>
      )}

      {toolEntries.length > 0 && (
        <Card variant="outlined" padding={0} style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>{t("menu.tools")}</Text>
          {toolEntries.map((entry, idx) => (
            <View
              key={entry.id}
              style={idx > 0 ? styles.rowDivider : undefined}
            >
              <ListRow
                icon={entry.icon}
                title={localizedNavLabel(t, entry)}
                onPress={() => goEntry(entry)}
              />
            </View>
          ))}
        </Card>
      )}

      <Pressable
        style={({ pressed }) => [styles.logoutBtn, pressed && { opacity: 0.8 }]}
        onPress={handleLogout}
        accessibilityRole="button"
        accessibilityLabel={t("auth.signOutLower")}
      >
        <Icon name="log-out-outline" size={20} color={c.danger} />
        <Text style={styles.logoutText}>{t("auth.signOut")}</Text>
      </Pressable>
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      profileCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        marginBottom: space.md,
      },
      profileInfo: { flex: 1 },
      rolePill: { marginTop: 6 },
      settingsBtn: { padding: 6 },

      sectionCard: { marginBottom: space.md },
      sectionLabel: {
        ...typography.overline,
        color: c.textMuted,
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
      },
      rowDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },

      logoutBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        paddingVertical: 14,
        gap: space.sm,
        borderWidth: 1,
        borderColor: c.dangerSubtle,
      },
      logoutText: { ...typography.button, color: c.danger },
    })
  );
}
