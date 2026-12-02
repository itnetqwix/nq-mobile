import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fetchSessionDetail } from "../../home/api/homeApi";
import { AppText, Button, Icon } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { radii, space, useThemeColors } from "../../../theme";
import { useUpgradeNudge } from "../hooks/useUpgradeNudge";
import { lessonWasUnrecorded } from "../lessonRecording";

/**
 * Shown once after a lesson to a Free user whose lesson was not recorded.
 * Post-lesson only — never mounted inside a live call. Silent on iOS (no plan sales).
 */
export function PlanRecordingCard({ sessionId }: { sessionId: string }) {
  const detail = useQuery({
    queryKey: ["plans", "recordingStatus", sessionId],
    queryFn: () => fetchSessionDetail(sessionId),
    enabled: !!sessionId,
    staleTime: 60_000,
    retry: 1,
  });
  // Unknown (loading or failed) means no pitch: never guess.
  if (!detail.data || !lessonWasUnrecorded(detail.data.session?.recording_status)) return null;
  return <RecordingCardBody />;
}

function RecordingCardBody() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { decision, dismiss, accept } = useUpgradeNudge(["recording"], { surface: "post_lesson" });
  if (!decision) return null;

  return (
    <View style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: c.surfaceMuted }]}>
          <Icon name="videocam-outline" size={20} color={c.brandNavy} />
        </View>
        <View style={{ flex: 1, gap: space.xxs }}>
          <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
            {t("plans.upsell.recording.title")}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t("plans.upsell.recording.body")}
          </AppText>
        </View>
        <Pressable
          hitSlop={12}
          onPress={() => {
            haptics.tap();
            dismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("plans.nudge.dismiss")}
        >
          <Icon name="close-circle-outline" size={20} color={c.textMuted} />
        </Pressable>
      </View>
      <Button
        size="sm"
        label={t("plans.upsell.recording.cta")}
        onPress={() => {
          haptics.press();
          accept();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.xl, padding: space.md, gap: space.smd, marginTop: space.md },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.smd },
  icon: { width: 40, height: 40, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
});
