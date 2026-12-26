import React from "react";
import { Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Avatar, Icon, PressableScale } from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { durations, useThemeColors } from "../../../theme";
import { useSettingsStyles } from "./settingsStyles";

type Props = {
  name: string;
  email: string;
  user: Record<string, unknown>;
  walletBalance: number;
  pointsBalance: number;
  onEditProfile: () => void;
  onOpenWallet: () => void;
  onOpenPoints: () => void;
  /** Admin-controlled (Points → Features). Defaults to shown. */
  showPoints?: boolean;
};

/**
 * The one signature block at the top of Settings: identity on top, wallet and points as
 * two quiet stats along the bottom of the same card (no separate tile cards).
 */
export function SettingsProfileHero({
  name,
  email,
  user,
  walletBalance,
  pointsBalance,
  onEditProfile,
  onOpenWallet,
  onOpenPoints,
  showPoints,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSettingsStyles();
  const reduceMotion = useReduceMotion();
  const enter = reduceMotion ? undefined : FadeInDown.duration(durations.slow);
  const pointsOn = showPoints !== false;

  return (
    <Animated.View entering={enter} style={styles.heroCard}>
      <PressableScale
        onPress={onEditProfile}
        pressedScale={0.99}
        accessibilityRole="button"
        accessibilityLabel={t("settings.editProfile", { defaultValue: "Edit profile" })}
        style={styles.heroTop}
      >
        <Avatar name={name} size="xl" user={user} />
        <View style={styles.heroText}>
          <Text style={styles.heroName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.heroEmail} numberOfLines={1}>
            {email}
          </Text>
          {/* Under the text, so it does not squeeze the name and email. */}
          <View style={styles.heroEdit}>
            <Text style={styles.heroEditLabel}>
              {t("settings.editProfile", { defaultValue: "Edit profile" })}
            </Text>
            <Icon name="chevron-forward" size={14} color={c.brandTextOn} />
          </View>
        </View>
      </PressableScale>

      <View style={styles.heroStats}>
        <PressableScale
          onPress={onOpenWallet}
          pressedScale={0.97}
          accessibilityRole="button"
          accessibilityLabel={t("settings.walletBalance", { defaultValue: "NetQwix Wallet" })}
          style={styles.heroStat}
        >
          <Text style={styles.heroStatLabel}>
            {t("settings.walletBalance", { defaultValue: "NetQwix Wallet" })}
          </Text>
          <Text style={styles.heroStatValue}>${Number(walletBalance).toFixed(2)}</Text>
        </PressableScale>

        {pointsOn ? (
          <>
            <View style={styles.heroStatDivider} />
            <PressableScale
              onPress={onOpenPoints}
              pressedScale={0.97}
              accessibilityRole="button"
              accessibilityLabel={t("settings.pointsCollected", { defaultValue: "Points" })}
              style={styles.heroStat}
            >
              <Text style={styles.heroStatLabel}>
                {t("settings.pointsCollected", { defaultValue: "Points" })}
              </Text>
              <Text style={styles.heroStatValue}>
                {pointsBalance} {pointsBalance === 1 ? "pt" : "pts"}
              </Text>
            </PressableScale>
          </>
        ) : null}
      </View>
    </Animated.View>
  );
}
