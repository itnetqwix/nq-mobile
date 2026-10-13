import React from "react";
import { StyleSheet, View } from "react-native";
import { ListRow, SectionHeader, type IconName } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { openShellSurface } from "../../../navigation/openShellSurface";
import type { ShellSurfaceParams } from "../../../navigation/openShellSurface";
import { radii, space, useThemedStyles } from "../../../theme";
import { SHELL_SURFACES } from "../../dashboard/config/shellSurfaces";

type Props = {
  /** The Account stack's navigation (so Back returns to Account). */
  navigation: any;
  accountType: string | null | undefined;
  onShareFeedback: () => void;
};

type Item = {
  key: string;
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
};

/**
 * Help shortcuts for the Account screen. Navigation, "My content" and expert tools live in the side
 * drawer and are deliberately not repeated here.
 */
export function AccountShortcuts({ navigation, accountType, onShareFeedback }: Props) {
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

  const help = compact([
    surface("supportChat", "chatbubble-ellipses-outline", t("account.support", { defaultValue: "Chat with support" })),
    surface("reportIssue", "alert-circle-outline", t("account.reportIssue", { defaultValue: "Report an issue" })),
    {
      key: "faq",
      icon: "help-circle-outline",
      title: t("settings.faq", { defaultValue: "FAQ" }),
      onPress: () => navigation.navigate("DashboardFeature", { featureId: "faq" }),
    },
    {
      key: "feedback",
      icon: "chatbubble-outline",
      title: t("settings.shareFeedback", { defaultValue: "Share feedback" }),
      onPress: onShareFeedback,
    },
  ]);

  const groups = [{ label: t("account.sectionSupport", { defaultValue: "Help" }), items: help }].filter(
    (g) => g.items.length > 0
  );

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
