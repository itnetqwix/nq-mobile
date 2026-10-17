import React, { useEffect, useState } from "react";
import { DateTime } from "luxon";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  pageSheetPaddingBottom,
  pageSheetPaddingTop,
} from "../../../lib/ui/useOverlaySheetStyles";
import { Button } from "../../../components/ui";
import { SuccessBurst } from "../../../lib/motion/FadeInView";
import { radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import { escrowMilestoneCopy, type EscrowMilestone } from "../escrowMilestone";
import type { SessionHandoffSummary } from "../sessionLiveApi";
import { Icon, type IconName } from "@/components/ui";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { useNavigation } from "@react-navigation/native";
import { useShallow } from "zustand/react/shallow";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useGamePlanViewer } from "../../sessions/hooks/useGamePlanViewer";
import {
  uploadPercent,
  useRecordingUploadStore,
} from "../../../stores/recordingUploadStore";

type Props = {
  visible: boolean;
  loading: boolean;
  summary: SessionHandoffSummary | null;
  isTrainer: boolean;
  /** When true, hide Rate — rating already completed this session. */
  ratingAlreadyDone?: boolean;
  recordingSaving?: boolean;
  hadRecording?: boolean;
  onRate: () => void;
  onRebook?: () => void;
  onRetry?: () => void;
  onDone: () => void;
};

export function SessionHandoffScreen({
  visible,
  loading,
  summary,
  isTrainer,
  ratingAlreadyDone = false,
  recordingSaving = false,
  hadRecording = false,
  onRate,
  onRebook,
  onRetry,
  onDone,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const [burst, setBurst] = useState(false);
  const [canDownload, setCanDownload] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [canPasswordShare, setCanPasswordShare] = useState(false);
  const { t } = useAppTranslation();
  const activeUploads = useRecordingUploadStore(
    useShallow((s) => Object.values(s.uploads).filter((u) => u.status === "uploading"))
  );
  const saving = recordingSaving || activeUploads.length > 0;
  const { openGamePlan, busySessionId, viewer: gamePlanViewer } = useGamePlanViewer();
  const gamePlanLinkReady = !!summary?.game_plan_url && summary.game_plan_pdf_status === "ready";

  useEffect(() => {
    if (visible) setBurst(true);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    void fetchStorageInfo()
      .then((info) => {
        const e = info.entitlements || {};
        setCanDownload(e.recordingDownloadEnabled === true);
        setCanShare(e.sharableRecordingEnabled === true);
        setCanPasswordShare(e.sharableRecordingPasswordAllowed === true);
      })
      .catch(() => {
        /* keep defaults */
      });
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View
        style={[
          styles.shell,
          {
            paddingTop: pageSheetPaddingTop(insets, 12),
            paddingBottom: pageSheetPaddingBottom(insets, 12),
          },
        ]}
      >
        <SuccessBurst
          visible={burst}
          label="Session complete"
          onDone={() => setBurst(false)}
        />
        <Text style={[styles.title, { color: c.text }]}>Session complete</Text>
        <Text style={[styles.sub, { color: c.textMuted }]}>
          {summary?.peer?.fullname
            ? `Lesson with ${summary.peer.fullname}`
            : "Here’s a quick summary of your lesson."}
        </Text>

        <View
          style={[
            styles.notesCard,
            { borderColor: c.border, backgroundColor: c.surfaceElevated, marginTop: space.md },
          ]}
        >
          <Text style={[styles.notesTitle, { color: c.text }]}>Session recordings</Text>
          <Text style={[styles.noteLine, { color: c.textMuted }]}>
            {saving
              ? t("calling.recordingUpload.handoffSaving", {
                  percent: uploadPercent(activeUploads),
                })
              : hadRecording
                ? "Your take is in Session recordings (private until you share)."
                : "Plus+ can record the lesson into Session recordings."}
          </Text>
          <Text style={[styles.noteLine, { color: c.textMuted }]}>
            · Download: {canDownload ? "unlocked" : "Pro / Max"}
          </Text>
          <Text style={[styles.noteLine, { color: c.textMuted }]}>
            · Share with partner: {canShare ? "unlocked" : "Pro / Max"}
          </Text>
          <Text style={[styles.noteLine, { color: c.textMuted }]}>
            · Password-protect share: {canPasswordShare ? "unlocked on Max" : "Max only"}
          </Text>
          <Pressable
            onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
            style={{ marginTop: 8 }}
          >
            <Text style={[typography.caption, { color: c.brandNavy, fontWeight: "700" }]}>
              View locker plans
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={c.brandNavy} style={{ marginTop: 24 }} />
        ) : !summary ? (
          <View style={[styles.notesCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
            <Text style={[styles.notesTitle, { color: c.text }]}>Could not load summary</Text>
            <Text style={[styles.noteLine, { color: c.textMuted }]}>
              Check your connection and try again from your schedule, or contact support if this persists.
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.cards} showsVerticalScrollIndicator={false}>
            <StatCard
              icon="time-outline"
              label="Duration"
              value={
                summary?.duration_minutes
                  ? `${summary.duration_minutes} min booked`
                  : "—"
              }
            />
            {summary?.total_extended_minutes ? (
              <StatCard
                icon="add-circle-outline"
                label="Extended"
                value={
                  summary.extension_count && summary.extension_count > 1
                    ? `+${summary.total_extended_minutes} min · ${summary.extension_count} extensions`
                    : `+${summary.total_extended_minutes} min`
                }
              />
            ) : null}
            {summary?.clips_reviewed_count ? (
              <StatCard
                icon="film-outline"
                label="Videos attached"
                value={`${summary.clips_reviewed_count}`}
              />
            ) : null}
            {isTrainer && summary?.game_plan_status ? (
              <StatCard
                icon="document-text-outline"
                label="Game plan"
                value={
                  summary.game_plan_publish_status === "draft"
                    ? "Draft (not shared)"
                    : summary.game_plan_pdf_status === "pending"
                      ? "PDF generating…"
                      : summary.game_plan_pdf_status === "failed"
                        ? "PDF failed — retry from locker"
                        : summary.game_plan_status === "available"
                          ? summary.game_plan_title ?? "Shared with trainee"
                          : summary.game_plan_status === "pending"
                            ? "Pending upload"
                            : "Not shared yet"
                }
              />
            ) : null}
            {isTrainer && gamePlanLinkReady ? (
              <Button
                label="Open game plan"
                variant="secondary"
                leftIcon="document-text-outline"
                loading={busySessionId === summary?.sessionId}
                onPress={() => void openGamePlan(summary!.sessionId, summary?.game_plan_title ?? undefined)}
              />
            ) : null}
            {isTrainer && summary?.live_notes_count ? (
              <StatCard
                icon="create-outline"
                label="Live notes"
                value={`${summary.live_notes_count} saved`}
              />
            ) : null}
            {!isTrainer && summary?.game_plan_status === "available" ? (
              <View style={[styles.notesCard, { borderColor: c.border, backgroundColor: c.brandAccentSubtle }]}>
                <Text style={[styles.notesTitle, { color: c.text }]}>Game plan ready</Text>
                <Text style={[styles.noteLine, { color: c.textMuted }]}>
                  {summary.game_plan_title
                    ? summary.game_plan_title
                    : "Your Expert shared a session plan. Open Game Plans in your locker."}
                </Text>
                {gamePlanLinkReady ? (
                  <Button
                    label="Open game plan"
                    leftIcon="document-text-outline"
                    loading={busySessionId === summary?.sessionId}
                    onPress={() => void openGamePlan(summary!.sessionId, summary?.game_plan_title ?? undefined)}
                    style={{ marginTop: space.sm }}
                  />
                ) : (
                  <Text style={[styles.noteLine, { color: c.textMuted, marginTop: 4 }]}>
                    PDF is being prepared — the link will appear here and in your chat with your Expert.
                  </Text>
                )}
              </View>
            ) : null}
            {!isTrainer && summary?.game_plan_status === "pending" ? (
              <View style={[styles.notesCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
                <Text style={[styles.notesTitle, { color: c.text }]}>Game plan coming soon</Text>
                <Text style={[styles.noteLine, { color: c.textMuted }]}>
                  Your Expert will update your game plan within 30 minutes after this lesson.
                  {summary.game_plan_expected_by
                    ? ` Expected by ${new Date(summary.game_plan_expected_by).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}.`
                    : ""}
                </Text>
              </View>
            ) : null}
            {!isTrainer && summary?.shared_notes?.length ? (
              <View style={[styles.notesCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
                <Text style={[styles.notesTitle, { color: c.text }]}>Expert notes</Text>
                {summary.shared_notes.map((n, i) => (
                  <Text key={`${i}-${n.text.slice(0, 12)}`} style={[styles.noteLine, { color: c.textMuted }]}>
                    · {n.text}
                  </Text>
                ))}
              </View>
            ) : null}
            {!isTrainer && summary?.escrow_milestone ? (
              <EscrowMilestoneCard milestone={summary.escrow_milestone} />
            ) : null}
          </ScrollView>
        )}

        <View style={styles.actions}>
          {!loading && !summary && onRetry ? (
            <Button label="Try again" variant="secondary" onPress={onRetry} />
          ) : null}
          {summary?.can_rate && !ratingAlreadyDone ? (
            <Button label="Rate session" leftIcon="star-outline" onPress={onRate} />
          ) : null}
          {ratingAlreadyDone ? (
            <Text style={[styles.sub, { color: c.textMuted, marginBottom: 0 }]}>
              Thanks — your rating was saved.
            </Text>
          ) : null}
          {!isTrainer && summary?.can_rebook && onRebook ? (
            <Button
              label={
                summary.rebook_suggestion
                  ? `Book same time next week · ${DateTime.fromISO(summary.rebook_suggestion.start_iso).toFormat("ccc h:mm a")}`
                  : "Book again"
              }
              variant="secondary"
              leftIcon="calendar-outline"
              onPress={onRebook}
            />
          ) : null}
          <Button
            label={saving ? "Back to locker" : "Done"}
            variant={ratingAlreadyDone ? "primary" : "ghost"}
            onPress={onDone}
          />
        </View>
        {gamePlanViewer}
      </View>
    </Modal>
  );
}

function EscrowMilestoneCard({ milestone }: { milestone: EscrowMilestone }) {
  const c = useThemeColors();
  const styles = useStyles();
  const copy = escrowMilestoneCopy(milestone);
  return (
    <View style={[styles.notesCard, { borderColor: c.border, backgroundColor: c.brandAccentSubtle }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="shield-checkmark-outline" size={18} color={c.brandNavy} />
        <Text style={[styles.notesTitle, { color: c.text }]}>{copy.title}</Text>
      </View>
      <Text style={[styles.noteLine, { color: c.textMuted }]}>{copy.body}</Text>
    </View>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  const c = useThemeColors();
  const styles = useStyles();
  return (
    <View style={[styles.statCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
      <Icon name={icon} size={18} color={c.brandNavy} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.statLabel, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.statValue, { color: c.text }]}>{value}</Text>
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      shell: { flex: 1, backgroundColor: palette.background, paddingHorizontal: space.md },
      title: { ...typography.titleMd, fontWeight: "800" },
      sub: { ...typography.bodySm, marginTop: 4, marginBottom: space.md },
      cards: { gap: space.sm, paddingBottom: space.md },
      statCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        padding: space.md,
        borderRadius: radii.md,
        borderWidth: 1,
      },
      statLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
      statValue: { ...typography.bodyMd, fontWeight: "700", marginTop: 2 },
      notesCard: {
        padding: space.md,
        borderRadius: radii.md,
        borderWidth: 1,
        gap: 6,
      },
      notesTitle: { ...typography.subtitle, fontWeight: "700" },
      noteLine: { ...typography.bodySm },
      actions: { gap: space.sm, marginTop: "auto" },
    })
  );
}
