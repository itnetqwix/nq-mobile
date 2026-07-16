import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, EmptyState } from "../../../components/ui";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchScheduledMeetings } from "../../home/api/homeApi";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import {
  canEnterLesson,
  canJoinSession,
  isSessionInProgress,
} from "../../../lib/sessions/sessionUtils";
import { navigationRef } from "../../../navigation/navigationRef";

export function MeetingRoomScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  const { accountType } = useAuth();

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: queryKeys.sessions.upcoming,
    queryFn: () => fetchScheduledMeetings("upcoming"),
    staleTime: 30_000,
  });

  const liveSessions = sessions.filter((s) => isSessionInProgress(s));

  const tips = useMemo(
    () => [
      t("meetingRoom.tipCamera"),
      t("meetingRoom.tipWifi"),
      t("meetingRoom.tipSpace"),
      t("meetingRoom.tipMaterials"),
    ],
    [t]
  );

  return (
    <View style={styles.root}>
      <View style={styles.heroCard}>
        <Ionicons name="videocam-outline" size={40} color={c.brandNavy} />
        <Text style={styles.heroTitle}>{t("meetingRoom.title")}</Text>
        <Text style={styles.heroSub}>{t("meetingRoom.subtitle")}</Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingCard}>
          <Text style={styles.loadingText}>{t("meetingRoom.checkingSessions")}</Text>
        </View>
      ) : liveSessions.length > 0 ? (
        <View style={styles.sessionsList}>
          <Text style={styles.sectionTitle}>{t("meetingRoom.activeSessions")}</Text>
          {liveSessions.map((session: any, idx: number) => {
            const isTrainerRole = accountType === AccountType.TRAINER;
            const other = isTrainerRole ? session.trainee_info : session.trainer_info;
            const name = other?.fullname || other?.fullName || t("meetingRoom.sessionFallback");
            return (
              <View key={`live-${session?._id ?? "row"}-${idx}`} style={styles.sessionCard}>
                <View style={styles.sessionInfo}>
                  <Text style={styles.sessionName}>{name}</Text>
                  <Text style={styles.sessionTime}>
                    {session.start_time} – {session.end_time}
                  </Text>
                </View>
                <Button
                  label={
                    canEnterLesson(session) && !canJoinSession(session)
                      ? t("meetingRoom.rejoin")
                      : t("meetingRoom.join")
                  }
                  leftIcon="videocam-outline"
                  size="sm"
                  fullWidth={false}
                  disabled={!canEnterLesson(session)}
                  onPress={() => {
                    const lessonId = session._id ?? session.id;
                    if (lessonId && navigationRef.isReady()) {
                      navigationRef.navigate("Meeting", {
                        lessonId: String(lessonId),
                      });
                    }
                  }}
                />
              </View>
            );
          })}
        </View>
      ) : (
        <EmptyState
          icon="calendar-outline"
          title={t("meetingRoom.noActiveTitle")}
          description={t("meetingRoom.noActiveDescription")}
        />
      )}

      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>{t("meetingRoom.tipsTitle")}</Text>
        {tips.map((tip) => (
          <View key={tip} style={styles.tipRow}>
            <Ionicons name="checkmark-circle-outline" size={16} color={c.success} />
            <Text style={styles.tipText}>{tip}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.surface, padding: space.md, gap: space.md },

      heroCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.lg,
        alignItems: "center",
        gap: space.sm,
        borderWidth: 1,
        borderColor: c.border,
      },
      heroTitle: { ...typography.titleMd, color: c.brandNavy },
      heroSub: { ...typography.bodyMd, color: c.textMuted, textAlign: "center" },

      loadingCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.lg,
        alignItems: "center",
        borderWidth: 1,
        borderColor: c.border,
      },
      loadingText: { ...typography.bodyMd, color: c.textMuted },

      sessionsList: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        borderWidth: 1,
        borderColor: c.border,
        gap: space.sm,
      },
      sectionTitle: { ...typography.subtitle, color: c.text },
      sessionCard: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.borderSubtle,
      },
      sessionInfo: { flex: 1 },
      sessionName: { ...typography.bodyMd, fontWeight: "700", color: c.text },
      sessionTime: { ...typography.caption, color: c.textMuted, marginTop: 2 },

      tipsCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        gap: space.sm,
        borderWidth: 1,
        borderColor: c.border,
      },
      tipsTitle: { ...typography.bodyMd, fontWeight: "700", color: c.text, marginBottom: 4 },
      tipRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
      tipText: { ...typography.bodySm, color: c.textSecondary, flex: 1 },
    })
  );
}
