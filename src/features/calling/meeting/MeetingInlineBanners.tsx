import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { SlideBanner } from "../../../lib/motion/FadeInView";
import { meetingTheme } from "../meetingTheme";
import { Icon } from "@/components/ui";
import {
  initiatorWaitingBody,
  initiatorWaitingTitle,
  partnerStayedBody,
  partnerStayedLeaveLabel,
  partnerStayedTitle,
  waitingAfterDeclineTitle,
} from "../lessonExitCopy";

export function MeetingRecordingTraineeNotice({
  top,
  onDismiss,
}: {
  top: number;
  onDismiss: () => void;
}) {
  // Icon only — copy lives in a11y; the lasting indicator is the PiP recording badge.
  return (
    <View style={[styles.recordNotice, { top }]} pointerEvents="box-none">
      <Pressable
        onPress={onDismiss}
        style={styles.peerRecordIconOnly}
        accessibilityRole="alert"
        accessibilityLabel="They're recording this session"
      >
        <View style={styles.peerRecordDot} />
      </Pressable>
    </View>
  );
}

export function MeetingRecordingUploadErrorNotice({
  top,
  title = "Upload failed",
  message = "Your recording couldn't be saved. Retry when you're back online.",
  onRetry,
  onDismiss,
}: {
  top: number;
  title?: string;
  message?: string;
  onRetry?: () => void;
  onDismiss: () => void;
}) {
  return (
    <View style={[styles.recordNotice, { top }]} pointerEvents="box-none">
      <View style={styles.recordNoticeCard} pointerEvents="auto">
        <Text style={styles.recordNoticeTitle}>{title}</Text>
        <Text style={styles.recordNoticeBody}>{message}</Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
          <Pressable onPress={onDismiss} style={[styles.recordNoticeBtn, styles.recordNoticeBtnSecondary]}>
            <Text style={[styles.recordNoticeBtnText, styles.recordNoticeBtnTextSecondary]}>Dismiss</Text>
          </Pressable>
          {onRetry ? (
            <Pressable onPress={onRetry} style={styles.recordNoticeBtn}>
              <Text style={styles.recordNoticeBtnText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function MeetingErrorBanner({
  top,
  lastError,
  joinDeniedCanTakeOver,
  canRetry,
  onTakeOver,
  onRetry,
  onDismiss,
}: {
  top: number;
  lastError: string;
  joinDeniedCanTakeOver: boolean;
  canRetry?: boolean;
  onTakeOver: () => void;
  onRetry?: () => void;
  onDismiss: () => void;
}) {
  return (
    <View style={[styles.errorBanner, { top }]}>
      <View style={styles.errorBannerBody}>
        <Text style={styles.errorText}>{lastError}</Text>
        {joinDeniedCanTakeOver ? (
          <Pressable
            onPress={onTakeOver}
            style={styles.takeoverBtn}
            accessibilityRole="button"
            accessibilityLabel="Take over lesson on this device"
          >
            <Text style={styles.takeoverBtnText}>Take over on this device</Text>
          </Pressable>
        ) : canRetry && onRetry ? (
          <Pressable
            onPress={onRetry}
            style={styles.takeoverBtn}
            accessibilityRole="button"
            accessibilityLabel="Retry lesson connection"
          >
            <Text style={styles.takeoverBtnText}>Retry</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable
        onPress={onDismiss}
        style={styles.errorDismissBtn}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Dismiss error"
      >
        <Icon name="close" size={18} color={meetingTheme.text} />
      </Pressable>
    </View>
  );
}

export function MeetingPartnerStayedBanner({
  isTrainer,
  onLeave,
}: {
  isTrainer: boolean;
  onLeave: () => void;
}) {
  return (
    <SlideBanner visible urgent style={styles.departureWaitBanner}>
      <Text style={styles.departureWaitTitle}>{partnerStayedTitle()}</Text>
      <Text style={styles.departureWaitBody}>{partnerStayedBody(isTrainer)}</Text>
      <Pressable style={styles.departureConcernBtn} onPress={onLeave}>
        <Text style={styles.departureConcernBtnText}>{partnerStayedLeaveLabel()}</Text>
      </Pressable>
    </SlideBanner>
  );
}

export function MeetingInitiatorWaitingOverlay({
  isTrainer,
  canSkipWaiting,
  onContinue,
}: {
  isTrainer: boolean;
  canSkipWaiting: boolean;
  onContinue: () => void;
}) {
  return (
    <View style={styles.departureWaitOverlay} pointerEvents="auto">
      <View style={styles.departureWaitCard}>
        <Text style={[styles.departureWaitTitle, styles.departureWaitCardTitle]}>
          {initiatorWaitingTitle()}
        </Text>
        <Text style={[styles.departureWaitBody, styles.departureWaitCardBody]}>
          {initiatorWaitingBody(isTrainer)}
        </Text>
        <Pressable
          style={[
            styles.departureConcernBtn,
            !canSkipWaiting && styles.departureConcernBtnMuted,
          ]}
          disabled={!canSkipWaiting}
          onPress={() => {
            if (!canSkipWaiting) return;
            onContinue();
          }}
        >
          <Text style={styles.departureConcernBtnText}>
            {canSkipWaiting ? "Continue without partner" : "Preparing…"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function MeetingWaitingAfterDeclineBanner({
  partnerName,
  rejoinSecondsLeft,
  showConcernButton,
  raisingConcern,
  concernRaisedAt,
  onRaiseConcern,
}: {
  partnerName: string;
  rejoinSecondsLeft: number | null | undefined;
  showConcernButton: boolean;
  raisingConcern: boolean;
  concernRaisedAt?: string | null;
  onRaiseConcern: () => void;
}) {
  return (
    <View style={styles.departureWaitBanner} pointerEvents="box-none">
      <Text style={styles.departureWaitTitle}>
        {waitingAfterDeclineTitle(partnerName)}
      </Text>
      {rejoinSecondsLeft != null ? (
        <Text style={styles.departureWaitBody}>
          Rejoin window: {Math.floor(rejoinSecondsLeft / 60)}:
          {String(rejoinSecondsLeft % 60).padStart(2, "0")}
        </Text>
      ) : null}
      {showConcernButton ? (
        <Pressable
          style={styles.departureConcernBtn}
          onPress={onRaiseConcern}
          disabled={raisingConcern}
        >
          <Text style={styles.departureConcernBtnText}>
            {raisingConcern ? "Submitting…" : "Report concern to support"}
          </Text>
        </Pressable>
      ) : null}
      {concernRaisedAt ? (
        <Text style={styles.departureWaitBody}>Concern submitted to support.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    backgroundColor: meetingTheme.errorBannerBg,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
    zIndex: 30,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  errorText: { color: meetingTheme.text, fontSize: 13 },
  errorBannerBody: { flex: 1, gap: 8 },
  errorDismissBtn: {
    padding: 2,
    marginLeft: 4,
  },
  takeoverBtn: {
    alignSelf: "flex-start",
    backgroundColor: meetingTheme.controlBgActive,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  takeoverBtnText: { color: meetingTheme.text, fontSize: 13, fontWeight: "700" },
  departureWaitOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: meetingTheme.pipShadow,
    padding: 24,
  },
  departureWaitCard: {
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: 16,
    padding: 20,
    gap: 8,
    maxWidth: 320,
  },
  departureWaitTitle: {
    color: meetingTheme.text,
    fontSize: 18,
    fontWeight: "700",
  },
  departureWaitBody: {
    color: meetingTheme.textTertiary,
    fontSize: 14,
    lineHeight: 20,
  },
  departureWaitCardTitle: { color: meetingTheme.modalText },
  departureWaitCardBody: { color: meetingTheme.modalTextSecondary },
  recordNotice: {
    position: "absolute",
    left: 16,
    right: 16,
    // Above top chrome (zIndex 50) so Dismiss/Retry receive touches.
    zIndex: 60,
    elevation: 12,
    alignItems: "center",
  },
  peerRecordPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: meetingTheme.recordNoticeBg,
    borderWidth: 1,
    borderColor: meetingTheme.recordNoticeBorder,
  },
  peerRecordIconOnly: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.recordNoticeBg,
    borderWidth: 1,
    borderColor: meetingTheme.recordNoticeBorder,
  },
  peerRecordDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: meetingTheme.recordingDot,
  },
  peerRecordText: {
    color: meetingTheme.text,
    fontSize: 13,
    fontWeight: "700",
  },
  recordNoticeCard: {
    maxWidth: 340,
    width: "100%",
    backgroundColor: meetingTheme.recordNoticeBg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: meetingTheme.recordNoticeBorder,
  },
  recordNoticeTitle: {
    color: meetingTheme.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 6,
  },
  recordNoticeBody: {
    color: meetingTheme.bannerBody,
    fontSize: 13,
    lineHeight: 18,
  },
  recordNoticeBtn: {
    marginTop: 12,
    alignSelf: "flex-end",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: meetingTheme.accent,
  },
  recordNoticeBtnSecondary: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: meetingTheme.barBorder,
  },
  recordNoticeBtnText: {
    color: meetingTheme.onPrimary,
    fontSize: 13,
    fontWeight: "700",
  },
  recordNoticeBtnTextSecondary: {
    color: meetingTheme.textTertiary,
  },
  departureWaitBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 120,
    backgroundColor: meetingTheme.departureBannerBg,
    borderRadius: 12,
    padding: 14,
    zIndex: 40,
  },
  departureConcernBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: meetingTheme.danger,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  departureConcernBtnMuted: {
    backgroundColor: meetingTheme.dangerMuted,
  },
  departureConcernBtnText: {
    color: meetingTheme.text,
    fontSize: 13,
    fontWeight: "700",
  },
});
