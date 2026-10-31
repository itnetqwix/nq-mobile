import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { SlideBanner } from "../../../lib/motion/FadeInView";
import { radii, space, typography, useThemeColors } from "../../../theme";
import {
  uploadPercent,
  useRecordingUploadStore,
  type RecordingUploadEntry,
} from "../../../stores/recordingUploadStore";
import {
  dismissRecordingUpload,
  retryRecordingUpload,
} from "../recordingUploadManager";

/**
 * Non-blocking recording upload status. `global` is mounted once at the app
 * root; `meeting` is mounted inside the lesson (iOS fullScreenModal covers the
 * root) and hides the global one while mounted.
 */
export function RecordingUploadPill({
  host,
  top,
  suppress = false,
}: {
  host: "global" | "meeting";
  top?: number;
  /** Hide while the lesson is live: saving is background work and must not sit over the controls. */
  suppress?: boolean;
}) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const uploads = useRecordingUploadStore((s) => s.uploads);
  const meetingHosts = useRecordingUploadStore((s) => s.meetingHosts);

  useEffect(() => {
    if (host !== "meeting") return;
    const { addMeetingHost, removeMeetingHost } = useRecordingUploadStore.getState();
    addMeetingHost();
    return removeMeetingHost;
  }, [host]);

  if (host === "global" && meetingHosts > 0) return null;
  if (suppress) return null;

  const entries = Object.values(uploads);
  const failed = entries.filter((u) => u.status === "failed");
  const active = entries.filter((u) => u.status === "uploading");
  const done = entries.filter((u) => u.status === "done");
  const visible = entries.length > 0;

  let body: React.ReactNode = null;
  if (failed.length > 0) {
    body = <FailedRow entries={failed} />;
  } else if (active.length > 0) {
    const percent = uploadPercent(active);
    body = (
      <>
        <View style={styles.row}>
          <ActivityIndicator size="small" color={c.brandNavy} />
          <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
            {active.length > 1
              ? t("calling.recordingUpload.savingMany", { count: active.length, percent })
              : t("calling.recordingUpload.saving", { percent })}
          </Text>
        </View>
        <View style={[styles.track, { backgroundColor: c.border }]}>
          <View
            style={[
              styles.fill,
              { backgroundColor: c.brandNavy, width: `${Math.max(4, percent)}%` },
            ]}
          />
        </View>
      </>
    );
  } else if (done.length > 0) {
    const audioOnly = done.every((u) => u.format === "m4a");
    body = (
      <View style={styles.row}>
        <Icon name="checkmark-circle" size={18} color={c.success} />
        <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
          {audioOnly
            ? t("calling.recordingUpload.audioSaved")
            : t("calling.recordingUpload.saved")}
        </Text>
      </View>
    );
  }

  return (
    <SlideBanner
      visible={visible}
      style={[styles.anchor, { top: top ?? insets.top + space.sm }]}
    >
      {body ? (
        <View
          style={[styles.pill, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}
          accessibilityLiveRegion="polite"
        >
          {body}
        </View>
      ) : null}
    </SlideBanner>
  );
}

function FailedRow({ entries }: { entries: RecordingUploadEntry[] }) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  return (
    <View style={styles.row}>
      <Icon name="alert-circle" size={18} color={c.danger} />
      <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
        {t("calling.recordingUpload.failed")}
      </Text>
      <Pressable
        onPress={() => entries.forEach((u) => void retryRecordingUpload(u.localUri).catch(() => false))}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel={t("calling.recordingUpload.retry")}
      >
        <Text style={[styles.actionText, { color: c.brandNavy }]}>
          {t("calling.recordingUpload.retry")}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => entries.forEach((u) => dismissRecordingUpload(u.localUri))}
        style={styles.action}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t("calling.recordingUpload.dismiss")}
      >
        <Icon name="close" size={16} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: "absolute",
    left: space.md,
    right: space.md,
    alignItems: "center",
    zIndex: 70,
    elevation: 14,
  },
  pill: {
    maxWidth: 360,
    minHeight: 44,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  label: { ...typography.label, flexShrink: 1 },
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
  },
  fill: { height: 3 },
  action: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { ...typography.label },
});
