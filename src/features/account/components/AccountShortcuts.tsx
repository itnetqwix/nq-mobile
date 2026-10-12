import React from "react";
import { StyleSheet, View } from "react-native";
import { ListRow, SectionHeader, type IconName } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AccountType } from "../../../constants/accountType";
import { openShellSurface } from "../../../navigation/openShellSurface";
import type { ShellSurfaceParams } from "../../../navigation/openShellSurface";
import { radii, space, useThemedStyles } from "../../../theme";
import { SHELL_SURFACES } from "../../dashboard/config/shellSurfaces";

type Props = {
  /** The Account stack's navigation (so Back returns to Account). */
  navigation: any;
  accountType: string | null | undefined;
};

type Item = {
  key: string;
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
};

/**
 * "My content" and expert tools for the Account screen. Navigation-only items (Home, Sessions, Book expert,
 * Friends, Community, Contact, About) live in the side drawer and are deliberately not repeated here;
 * wallet, profile, preferences and sign-out are already part of the settings sections below.
 */
export function AccountShortcuts({ navigation, accountType }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();

  const allowed = (id: ShellSurfaceParams["surfaceId"]) =>
    SHELL_SURFACES.find((s) => s.id === id)?.allowedRoles.includes(accountType as never) ?? false;

  const surface = (
    id: ShellSurfaceParams["surfaceId"],
    icon: IconName,
    title: string,
    subtitle?: string
  ): Item | null =>
    allowed(id) ? { key: id, icon, title, subtitle, onPress: () => openShellSurface(navigation, { surfaceId: id }) } : null;

  const compact = (items: (Item | null)[]) => items.filter((i): i is Item => i !== null);

  const mine = compact([
    surface("clips", "film-outline", t("account.videos", { defaultValue: "Videos" }), t("account.videosSub", { defaultValue: "Your locker and clips" })),
    surface("gamePlans", "document-text-outline", t("account.gamePlans", { defaultValue: "Game plans" })),
    surface("sessionRecordings", "play-circle-outline", t("account.recordings", { defaultValue: "Session recordings" })),
    surface("savedLessons", "bookmark-outline", t("account.savedLessons", { defaultValue: "Saved lessons" })),
    {
      key: "capture",
      icon: "videocam-outline",
      title: t("account.capture", { defaultValue: "Record a clip" }),
      onPress: () => navigation.getParent()?.navigate("Capture"),
    },
  ]);

  const expert =
    accountType === AccountType.TRAINER
      ? compact([
          surface("trainerReviews", "star-outline", t("account.reviews", { defaultValue: "Reviews" })),
          surface("trainerInsights", "trending-up-outline", t("account.insights", { defaultValue: "Insights" })),
        ])
      : [];

  const help = compact([
    surface("supportChat", "chatbubble-ellipses-outline", t("account.support", { defaultValue: "Chat with support" })),
    surface("reportIssue", "help-circle-outline", t("account.reportIssue", { defaultValue: "Report an issue" })),
  ]);

  const groups = [
    { label: t("account.sectionMine", { defaultValue: "My content" }), items: mine },
    { label: t("account.sectionExpert", { defaultValue: "Expert tools" }), items: expert },
    { label: t("account.sectionSupport", { defaultValue: "Help" }), items: help },
  ].filter((g) => g.items.length > 0);

  return (
    <View testID="account-shortcuts">
      {groups.map((g) => (
        <View key={g.label}>
          <SectionHeader label={g.label} />
          <View style={styles.group}>
            {g.items.map((i) => (
              <ListRow key={i.key} icon={i.icon} title={i.title} subtitle={i.subtitle} onPress={i.onPress} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((colors) =>
    StyleSheet.create({
      group: {
        marginTop: space.xs,
        marginBottom: space.sm,
        borderRadius: radii.lg,
        overflow: "hidden",
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
      },
    })
  );
}
