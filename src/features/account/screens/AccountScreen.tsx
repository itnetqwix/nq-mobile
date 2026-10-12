import { useNavigation } from "@react-navigation/native";
import React, { useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { ListRow, ProfileAvatar, SectionHeader, type IconName } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AccountType } from "../../../constants/accountType";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { SHELL_SURFACES } from "../../dashboard/config/shellSurfaces";
import type { HomeStackParamList } from "../../../navigation/types";

type SurfaceId = HomeStackParamList["ShellSurface"]["surfaceId"];

type Row = {
  key: string;
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  destructive?: boolean;
};

/**
 * One place for everything that is "mine": profile, wallet, videos, support and settings.
 * Replaces digging through the side drawer (Airbnb / Zomato "Profile" tab pattern).
 */
export function AccountScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const navigation = useNavigation();
  const { user, accountType, signOut } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const name = String((user as Record<string, unknown> | null)?.fullname ?? "");
  const email = String((user as Record<string, unknown> | null)?.email ?? "");

  const openSurface = (surfaceId: SurfaceId) =>
    (navigation as any).navigate("Home", { screen: "ShellSurface", params: { surfaceId } });
  const openFeature = (featureId: string) =>
    (navigation as any).navigate("Home", { screen: "DashboardFeature", params: { featureId } });
  const openTab = (tab: string) => (navigation as any).navigate(tab);

  const allowed = (id: SurfaceId) =>
    SHELL_SURFACES.find((s) => s.id === id)?.allowedRoles.includes(accountType as never) ?? false;

  const surfaceRow = (
    id: SurfaceId,
    icon: IconName,
    title: string,
    subtitle?: string
  ): Row | null =>
    allowed(id) ? { key: id, icon, title, subtitle, onPress: () => openSurface(id) } : null;

  const sections = useMemo(() => {
    const compact = (rows: (Row | null)[]) => rows.filter((r): r is Row => r !== null);
    return [
      {
        label: t("account.sectionMoney", { defaultValue: "Money" }),
        rows: compact([
          surfaceRow("wallet", "wallet-outline", t("account.wallet", { defaultValue: "Wallet" }), t("account.walletSub", { defaultValue: "Balance, top-up and cards" })),
          surfaceRow("transactions", "receipt-outline", t("account.transactions", { defaultValue: "Transactions" })),
        ]),
      },
      {
        label: t("account.sectionMine", { defaultValue: "My content" }),
        rows: compact([
          surfaceRow("clips", "film-outline", t("account.videos", { defaultValue: "Videos" }), t("account.videosSub", { defaultValue: "Your locker and clips" })),
          surfaceRow("gamePlans", "document-text-outline", t("account.gamePlans", { defaultValue: "Game plans" })),
          surfaceRow("sessionRecordings", "play-circle-outline", t("account.recordings", { defaultValue: "Session recordings" })),
          surfaceRow("savedLessons", "bookmark-outline", t("account.savedLessons", { defaultValue: "Saved lessons" })),
          {
            key: "capture",
            icon: "videocam-outline",
            title: t("account.capture", { defaultValue: "Record a clip" }),
            onPress: () => openTab("Capture"),
          },
        ]),
      },
      {
        label: t("account.sectionCommunity", { defaultValue: "Community" }),
        rows: compact([
          { key: "friends", icon: "people-outline", title: t("account.friends", { defaultValue: "Friends" }), onPress: () => openFeature("friends") },
          surfaceRow("invite", "gift-outline", t("account.invite", { defaultValue: "Invite friends" })),
          surfaceRow("notifications", "notifications-outline", t("account.notifications", { defaultValue: "Notifications" })),
        ]),
      },
      ...(isTrainer
        ? [
            {
              label: t("account.sectionExpert", { defaultValue: "Expert tools" }),
              rows: compact([
                surfaceRow("trainerSchedule", "calendar-outline", t("account.trainerSchedule", { defaultValue: "My availability" })),
                surfaceRow("trainerPromoCodes", "ticket-outline", t("account.promoCodes", { defaultValue: "Promo codes" })),
                surfaceRow("trainerReviews", "star-outline", t("account.reviews", { defaultValue: "Reviews" })),
                surfaceRow("trainerInsights", "trending-up-outline", t("account.insights", { defaultValue: "Insights" })),
              ]),
            },
          ]
        : []),
      {
        label: t("account.sectionSupport", { defaultValue: "Help & settings" }),
        rows: compact([
          surfaceRow("supportChat", "chatbubble-ellipses-outline", t("account.support", { defaultValue: "Chat with support" })),
          surfaceRow("reportIssue", "help-circle-outline", t("account.reportIssue", { defaultValue: "Report an issue" })),
          surfaceRow("settings", "settings-outline", t("account.settings", { defaultValue: "Settings" })),
        ]),
      },
    ].filter((s) => s.rows.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountType, isTrainer, t]);

  const confirmSignOut = () =>
    Alert.alert(
      t("account.signOutTitle", { defaultValue: "Sign out?" }),
      t("account.signOutBody", { defaultValue: "You can sign back in any time." }),
      [
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
        { text: t("account.signOut", { defaultValue: "Sign out" }), style: "destructive", onPress: () => void signOut() },
      ]
    );

  return (
    <ScrollView testID="account-screen" contentContainerStyle={styles.content}>
      <View style={styles.profileCard}>
        <ProfileAvatar user={user as Record<string, unknown> | null} name={name} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{name || t("account.you", { defaultValue: "You" })}</Text>
          {email ? <Text style={styles.email} numberOfLines={1}>{email}</Text> : null}
        </View>
      </View>
      {allowed("editProfile") ? (
        <View style={styles.group}>
          <ListRow
            icon="person-outline"
            title={t("account.editProfile", { defaultValue: "Edit profile" })}
            onPress={() => openSurface("editProfile")}
          />
        </View>
      ) : null}

      {sections.map((section) => (
        <View key={section.label}>
          <SectionHeader label={section.label} />
          <View style={styles.group}>
            {section.rows.map((row) => (
              <ListRow
                key={row.key}
                icon={row.icon}
                title={row.title}
                subtitle={row.subtitle}
                onPress={row.onPress}
                destructive={row.destructive}
              />
            ))}
          </View>
        </View>
      ))}

      <View style={[styles.group, { marginTop: space.lg }]}>
        <ListRow
          icon="log-out-outline"
          title={t("account.signOut", { defaultValue: "Sign out" })}
          onPress={confirmSignOut}
          destructive
          hideChevron
        />
      </View>
    </ScrollView>
  );
}

function useStyles() {
  const c = useThemeColors();
  return useThemedStyles((colors) =>
    StyleSheet.create({
      content: { paddingBottom: space.xl * 3, gap: space.xs },
      profileCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.md,
        marginHorizontal: space.md,
        marginTop: space.md,
        borderRadius: radii.lg,
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
      },
      name: { ...typography.titleMd, color: c.text },
      email: { ...typography.bodySm, color: colors.textMuted },
      group: {
        marginHorizontal: space.md,
        marginTop: space.xs,
        borderRadius: radii.lg,
        overflow: "hidden",
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
      },
    })
  );
}
