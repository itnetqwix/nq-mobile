import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "../../../../components/ui";
import { AccountType } from "../../../../constants/accountType";
import {
  canEnterLesson,
  formatSessionWhen,
  isInstantLessonLive,
  shouldShowRejoin,
} from "../../../../lib/sessions/sessionUtils";
import { navigationRef } from "../../../../navigation/navigationRef";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { HomeUserAvatar } from "../home/HomeUserAvatar";
import { Icon } from "@/components/ui";

type Props = {
  session: Record<string, unknown>;
  onOpenSession?: () => void;
};

export function ContinueWhereYouLeftOffCard({ session, onOpenSession }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const other = (session.trainer_info ?? session.trainerInfo) as Record<string, unknown> | undefined;
  const name = String(other?.fullname ?? other?.fullName ?? "Coach");
  const category = String(other?.category ?? session.category ?? "");
  const { dateLabel, timeLabel } = formatSessionWhen(session);
  const lessonId = String(session._id ?? session.id ?? "");
  const canJoin = canEnterLesson(session);

  const live = isInstantLessonLive(session);
  const when = [dateLabel, timeLabel].filter(Boolean).join(" · ");

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <Text style={styles.kicker}>{t("traineeDiscover.continueTitle")}</Text>
        {live ? (
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>{t("traineeDiscover.liveNow", { defaultValue: "Live now" })}</Text>
          </View>
        ) : null}
      </View>
      <Pressable
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.92 }]}
        onPress={onOpenSession}
        disabled={!onOpenSession}
        accessibilityRole="button"
      >
        <View style={styles.avatarRing}>
          <HomeUserAvatar uri={other?.profile_picture as string} name={name} size={52} />
        </View>
        <View style={styles.meta}>
          <Text style={styles.name} numberOfLines={1}>
            {t("traineeDiscover.continueWith", { name })}
          </Text>
          {!!category && (
            <Text style={styles.sub} numberOfLines={1}>
              {category}
            </Text>
          )}
          {!!when && (
            <View style={styles.whenRow}>
              <Icon name="calendar-outline" size={13} color={c.textMuted} />
              <Text style={styles.when} numberOfLines={1}>
                {when}
              </Text>
            </View>
          )}
        </View>
        {onOpenSession ? <Icon name="chevron-forward" size={20} color={c.textMuted} /> : null}
      </Pressable>
      {canJoin && lessonId ? (
        <Button
          label={
            shouldShowRejoin(session)
              ? t("traineeDiscover.rejoinNow", { defaultValue: "Rejoin Now" })
              : t("traineeDiscover.joinNow")
          }
          leftIcon="videocam-outline"
          size="md"
          style={styles.cta}
          onPress={() => {
            if (navigationRef.isReady()) {
              navigationRef.navigate("Meeting", { lessonId });
            }
          }}
        />
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      card: {
        backgroundColor: palette.brandSubtle,
        borderRadius: radii.lg,
        padding: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        borderLeftWidth: 3,
        borderLeftColor: palette.brandAccent,
      },
      headRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
        marginBottom: space.md,
      },
      kicker: { ...typography.caption, color: palette.brandAccent, fontWeight: "700", flexShrink: 1 },
      livePill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: palette.successSubtle,
      },
      liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.success },
      liveText: { ...typography.caption, fontSize: 11, fontWeight: "700", color: palette.successText },
      row: { flexDirection: "row", alignItems: "center", gap: space.md },
      avatarRing: {
        padding: 2,
        borderRadius: 999,
        borderWidth: 2,
        borderColor: palette.brandAccent,
        backgroundColor: palette.surfaceMuted,
      },
      meta: { flex: 1, minWidth: 0, gap: 2 },
      name: { ...typography.titleSm, color: palette.text, fontWeight: "700" },
      sub: { ...typography.caption, color: palette.textMuted },
      whenRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
      when: { ...typography.caption, color: palette.text, fontWeight: "600", flexShrink: 1 },
      cta: { marginTop: space.md },
    })
  );
}
