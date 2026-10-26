import React, { useEffect, useState } from "react";
import { DateTime } from "luxon";
import {
  ActivityIndicator,
  Modal,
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
import { Button, Card } from "../../../components/ui";
import { SuccessBurst } from "../../../lib/motion/FadeInView";
import { layout, radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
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
          label={t("calling.handoff.title")}
          onDone={() => setBurst(false)}
        />
        <View style={styles.hero}>
          <View style={[styles.heroMark, { backgroundColor: c.brandSubtle }]}>
            <Icon name="checkmark-circle" size={28} color={c.brandNavy} />
          </View>
          <View style={styles.heroText}>
            <Text style={[styles.title, { color: c.text }]}>{t("calling.handoff.title")}</Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>
              {summary?.peer?.fullname
                ? t("calling.handoff.subtitleWithPeer", { name: summary.peer.fullname })
                : t("calling.handoff.subtitleFallback")}
            </Text>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={c.brandNavy} style={{ marginTop: 24 }} />
        ) : !summary ? (
          <Card variant="outlined" style={styles.block}>
            <Text style={[styles.notesTitle, { color: c.text }]}>
              {t("calling.handoff.loadFailedTitle")}
            </Text>
            <Text style={[styles.noteLine, { color: c.textMuted }]}>
              {t("calling.handoff.loadFailedBody")}
            </Text>
          </Card>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.cards}
            showsVerticalScrollIndicator={false}
          >
            <Card variant="outlined" padding={0} style={styles.statStrip}>
              <StatCell
                icon="time-outline"
                label={t("calling.handoff.duration")}
                value={
                  summary.duration_minutes
                    ? t("calling.handoff.durationValue", { minutes: summary.duration_minutes })
                    : "—"
                }
              />
              {summary.total_extended_minutes ? (
                <StatCell
                  icon="add-circle-outline"
                  label={t("calling.handoff.extended")}
                  value={
                    summary.extension_count && summary.extension_count > 1
                      ? t("calling.handoff.extendedMany", {
                          minutes: summary.total_extended_minutes,
                          count: summary.extension_count,
                        })
                      : t("calling.handoff.extendedOnce", {
                          minutes: summary.total_extended_minutes,
                        })
                  }
                />
              ) : null}
              {summary.clips_reviewed_count ? (
                <StatCell
                  icon="film-outline"
                  label={t("calling.handoff.videosAttached")}
                  value={`${summary.clips_reviewed_count}`}
                />
              ) : null}
              {isTrainer && summary.game_plan_status ? (
                <StatCell
                  icon="document-text-outline"
                  label={t("calling.handoff.gamePlan")}
                  value={
                    summary.game_plan_publish_status === "draft"
                      ? t("calling.handoff.gamePlanDraft")
                      : summary.game_plan_pdf_status === "pending"
                        ? t("calling.handoff.gamePlanPdfPending")
                        : summary.game_plan_pdf_status === "failed"
                          ? t("calling.handoff.gamePlanPdfFailed")
                          : summary.game_plan_status === "available"
                            ? summary.game_plan_title ?? t("calling.handoff.gamePlanShared")
                            : summary.game_plan_status === "pending"
                              ? t("calling.handoff.gamePlanPending")
                              : t("calling.handoff.gamePlanNotShared")
                  }
                />
              ) : null}
              {isTrainer && summary.live_notes_count ? (
                <StatCell
                  icon="create-outline"
                  label={t("calling.handoff.liveNotes")}
                  value={t("calling.handoff.liveNotesValue", { count: summary.live_notes_count })}
                />
              ) : null}
            </Card>

            <Card variant="outlined">
              <Text style={[styles.notesTitle, { color: c.text }]}>
                {t("calling.handoff.recordingsTitle")}
              </Text>
              <Text style={[styles.noteLine, { color: c.textMuted }]}>
                {saving
                  ? t("calling.recordingUpload.handoffSaving", {
                      percent: uploadPercent(activeUploads),
                    })
                  : hadRecording
                    ? t("calling.handoff.recordingsHadTake")
                    : t("calling.handoff.recordingsPlus")}
              </Text>
              <PerkRow
                unlocked={canDownload}
                label={t("calling.handoff.download")}
                lockedLabel={t("calling.handoff.proMax")}
              />
              <PerkRow
                unlocked={canShare}
                label={t("calling.handoff.sharePartner")}
                lockedLabel={t("calling.handoff.proMax")}
              />
              <PerkRow
                unlocked={canPasswordShare}
                label={t("calling.handoff.passwordShare")}
                lockedLabel={t("calling.handoff.maxOnly")}
              />
              <Button
                label={t("calling.handoff.viewLockerPlans")}
                variant="link"
                fullWidth={false}
                onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
                style={styles.planLink}
              />
            </Card>

            {isTrainer && gamePlanLinkReady ? (
              <Button
                label={t("calling.handoff.openGamePlan")}
                variant="secondary"
                leftIcon="document-text-outline"
                loading={busySessionId === summary.sessionId}
                onPress={() => void openGamePlan(summary.sessionId, summary.game_plan_title ?? undefined)}
              />
            ) : null}
            {!isTrainer && summary.game_plan_status === "available" ? (
              <Card variant="outlined" style={{ backgroundColor: c.brandAccentSubtle }}>
                <Text style={[styles.notesTitle, { color: c.text }]}>
                  {t("calling.handoff.gamePlanReady")}
                </Text>
                <Text style={[styles.noteLine, { color: c.textMuted }]}>
                  {summary.game_plan_title
                    ? summary.game_plan_title
                    : t("calling.handoff.gamePlanReadyBody")}
                </Text>
                {gamePlanLinkReady ? (
                  <Button
                    label={t("calling.handoff.openGamePlan")}
                    leftIcon="document-text-outline"
                    loading={busySessionId === summary.sessionId}
                    onPress={() => void openGamePlan(summary.sessionId, summary.game_plan_title ?? undefined)}
                    style={{ marginTop: space.sm }}
                  />
                ) : (
                  <Text style={[styles.noteLine, { color: c.textMuted, marginTop: 4 }]}>
                    {t("calling.handoff.gamePlanPdfPreparing")}
                  </Text>
                )}
              </Card>
            ) : null}
            {!isTrainer && summary.game_plan_status === "pending" ? (
              <Card variant="outlined">
                <Text style={[styles.notesTitle, { color: c.text }]}>
                  {t("calling.handoff.gamePlanComing")}
                </Text>
                <Text style={[styles.noteLine, { color: c.textMuted }]}>
                  {t("calling.handoff.gamePlanComingBody")}
                  {summary.game_plan_expected_by
                    ? t("calling.handoff.gamePlanExpected", {
                        time: new Date(summary.game_plan_expected_by).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                          hour12: true,
                        }),
                      })
                    : ""}
                </Text>
              </Card>
            ) : null}
            {!isTrainer && summary.shared_notes?.length ? (
              <Card variant="outlined">
                <Text style={[styles.notesTitle, { color: c.text }]}>
                  {t("calling.handoff.expertNotes")}
                </Text>
                {summary.shared_notes.map((n, i) => (
                  <Text key={`${i}-${n.text.slice(0, 12)}`} style={[styles.noteLine, { color: c.textMuted }]}>
                    · {n.text}
                  </Text>
                ))}
              </Card>
            ) : null}
            {!isTrainer && summary.escrow_milestone ? (
              <EscrowMilestoneCard milestone={summary.escrow_milestone} />
            ) : null}
          </ScrollView>
        )}

        <View style={styles.actions}>
          {!loading && !summary && onRetry ? (
            <Button label={t("common.tryAgain")} variant="secondary" onPress={onRetry} />
          ) : null}
          {summary?.can_rate && !ratingAlreadyDone ? (
            <Button
              label={t("calling.handoff.rateSession")}
              leftIcon="star-outline"
              onPress={onRate}
            />
          ) : null}
          {ratingAlreadyDone ? (
            <Text style={[styles.thanks, { color: c.textMuted }]}>
              {t("calling.handoff.ratingSaved")}
            </Text>
          ) : null}
          {!isTrainer && summary?.can_rebook && onRebook ? (
            <Button
              label={
                summary.rebook_suggestion
                  ? t("calling.handoff.bookSameTime", {
                      when: DateTime.fromISO(summary.rebook_suggestion.start_iso).toFormat("ccc h:mm a"),
                    })
                  : t("calling.handoff.bookAgain")
              }
              variant="secondary"
              leftIcon="calendar-outline"
              onPress={onRebook}
            />
          ) : null}
          <Button
            label={saving ? t("calling.handoff.backToLocker") : t("common.done")}
            variant="primary"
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
    <Card variant="outlined" style={{ backgroundColor: c.brandAccentSubtle }}>
      <View style={styles.escrowHead}>
        <Icon name="shield-checkmark-outline" size={18} color={c.brandNavy} />
        <Text style={[styles.notesTitle, { color: c.text }]}>{copy.title}</Text>
      </View>
      <Text style={[styles.noteLine, { color: c.textMuted }]}>{copy.body}</Text>
    </Card>
  );
}

function StatCell({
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
    <View style={styles.statCell}>
      <Icon name={icon} size={16} color={c.brandNavy} />
      <Text style={[styles.statLabel, { color: c.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.statValue, { color: c.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function PerkRow({
  unlocked,
  label,
  lockedLabel,
}: {
  unlocked: boolean;
  label: string;
  lockedLabel: string;
}) {
  const c = useThemeColors();
  const styles = useStyles();
  const { t } = useAppTranslation();
  return (
    <View style={styles.perkRow}>
      <Icon
        name={unlocked ? "checkmark-circle" : "lock-closed-outline"}
        size={16}
        color={unlocked ? c.success : c.textMuted}
      />
      <Text style={[styles.perkLabel, { color: c.text }]}>{label}</Text>
      <Text style={[styles.perkState, { color: unlocked ? c.success : c.textMuted }]}>
        {unlocked ? t("calling.handoff.unlocked") : lockedLabel}
      </Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      shell: { flex: 1, backgroundColor: palette.background, paddingHorizontal: space.md },
      hero: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.md,
      },
      heroMark: {
        width: 48,
        height: 48,
        borderRadius: radii.pill,
        alignItems: "center",
        justifyContent: "center",
      },
      heroText: { flex: 1, minWidth: 0 },
      title: { ...typography.titleMd, fontWeight: "800" },
      sub: { ...typography.bodySm, marginTop: 2 },
      scroll: { flex: 1 },
      cards: { gap: space.sm, paddingBottom: space.md },
      block: { gap: 6 },
      statStrip: {
        flexDirection: "row",
        flexWrap: "wrap",
      },
      statCell: {
        minWidth: "44%",
        flexGrow: 1,
        padding: space.md,
        gap: 4,
      },
      statLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
      statValue: { ...typography.bodyMd, fontWeight: "700" },
      notesTitle: { ...typography.subtitle, fontWeight: "700", marginBottom: 6 },
      noteLine: { ...typography.bodySm, marginBottom: space.sm },
      perkRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        minHeight: layout.minTapTarget - 8,
      },
      perkLabel: { ...typography.bodySm, flex: 1, fontWeight: "600" },
      perkState: { ...typography.caption, fontWeight: "700" },
      planLink: { alignSelf: "flex-start", marginTop: space.xs },
      escrowHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
      thanks: { ...typography.bodySm, textAlign: "center" },
      actions: { gap: space.sm, paddingTop: space.sm },
    })
  );
}
