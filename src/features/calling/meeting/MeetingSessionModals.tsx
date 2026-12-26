import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useQueryClient } from "@tanstack/react-query";

import { AccountType } from "../../../constants/accountType";
import { durations } from "../../../theme/motion";
import { navigateToBookTrainer, navigateToMyLocker, navigateToWalletTopUp } from "../../../navigation/navigationRef";
import { track } from "../../../lib/analytics";
import {
  invalidateSessionsNow,
  patchSessionInQueryCaches,
} from "../../../lib/queryInvalidation";
import { optimisticViewerRatingsPatch } from "../../../lib/sessions/sessionRatingUtils";
import { reportOpsEvent } from "../../ops/opsEventsApi";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";
import { clipIdOf } from "../clipSyncUtils";
import { meetingTheme } from "../meetingTheme";
import { ClipPickerModal } from "../components/ClipPickerModal";
import { ExtensionWaitingForCoachModal } from "../components/ExtensionWaitingForCoachModal";
import { RatingsModal } from "../components/RatingsModal";
import { SessionDepartureModal } from "../components/SessionDepartureModal";
import { EarlyEndReasonModal } from "../components/EarlyEndReasonModal";
import { SessionExtensionModal } from "../components/SessionExtensionModal";
import { SessionGamePlanModal } from "../components/SessionGamePlanModal";
import { SessionHandoffScreen } from "../components/SessionHandoffScreen";
import { SessionRejoinBlockedModal } from "../components/SessionRejoinBlockedModal";
import { SessionScreenshotDetailsModal } from "../components/SessionScreenshotDetailsModal";
import { SessionScreenshotSheet } from "../components/SessionScreenshotSheet";
import { ScreenshotUploadChip } from "../components/ScreenshotUploadChip";
import {
  SessionTimeWarningModal,
  type SessionWarningKind,
} from "../components/SessionTimeWarningModal";
import { TrainerExtensionRequestModal } from "../components/TrainerExtensionRequestModal";
import { useExtensionPickerPrefetch } from "../hooks/useExtensionPickerPrefetch";
import type { SessionHandoffSummary } from "../sessionLiveApi";
import type { UseSessionExtensionFlow } from "../useSessionExtensionFlow";
import { markSessionRatingShown, stashPendingSessionRating } from "../postSessionRatingStore";
import { replaceQueuedUploadUri } from "../screenshotUploadQueue";

type DepartureApi = {
  prompt: unknown;
  responding: boolean;
  respondError?: string | null;
  /** Set while the lesson cannot be ended yet: only Stay is offered. */
  endBlockedHint?: string | null;
  respond: (
    acceptEnd: boolean,
    reason?: { reasonCode?: string; reasonText?: string } | null
  ) => boolean | Promise<boolean | void> | void | Promise<void>;
};

type ScreenshotApi = {
  screenshotKeys: string[];
  /** True once any frame was captured this lesson (or restored from the server). */
  hasCaptures?: boolean;
  disposePendingPreview?: () => void;
  replacePendingUpload: (uri: string) => void | Promise<void>;
  refreshScreenshots: () => void | Promise<void>;
};

type LiveLessonUxApi = {
  activeModal: string | null;
  rejoinBlockedReason?: string | null;
  showExtensionWaitingCoach: boolean;
};

type ExtensionPreview = {
  allowed?: boolean;
  amount?: number;
} | null | undefined;

export type MeetingSessionModalsProps = {
  lessonId: string;
  isTrainer: boolean;
  accountType: (typeof AccountType)[keyof typeof AccountType] | string | null;
  myId: string;
  peerId: string;
  peerDisplayName: string;
  authUser: unknown;
  session: Record<string, any> | null;
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
  sessionBookingClips: ClipRow[];
  selectedClips: unknown[];
  handleClipsPicked: (clips: ClipRow[]) => void;
  handleTraineeClipsPicked: (clips: ClipRow[]) => void;
  screenshotSheetOpen: boolean;
  setScreenshotSheetOpen: (open: boolean) => void;
  screenshotDetailsOpen: boolean;
  setScreenshotDetailsOpen: (open: boolean) => void;
  pendingScreenshotKey: string | null;
  setPendingScreenshotKey: (key: string | null) => void;
  pendingScreenshotPreviewUri: string | null;
  setPendingScreenshotPreviewUri: (uri: string | null) => void;
  pendingScreenshotPreviewRef: React.MutableRefObject<string | null>;
  /** Tells the glue hook a caption save is still waiting on the upload, so it can block a second capture. */
  onScreenshotCaptionQueuedChange?: (pending: boolean) => void;
  screenshot: ScreenshotApi;
  gamePlanOpen: boolean;
  setGamePlanOpen: (open: boolean) => void;
  gamePlanOpenedFromWrapUpRef: React.MutableRefObject<boolean>;
  setWrapUpOpen: (open: boolean) => void;
  setRatingsOpen: (open: boolean) => void;
  traineeExtendOpen: boolean;
  setTraineeExtendOpen: (open: boolean) => void;
  lessonTimerRemainingSeconds: number | null | undefined;
  lessonTimerStatus: string;
  extensionFlow: UseSessionExtensionFlow;
  departure: DepartureApi;
  setPartnerStayedAfterDeparture: (v: boolean) => void;
  leaveReasonOpen: boolean;
  setLeaveReasonOpen: (open: boolean) => void;
  endPartnerReasonOpen: boolean;
  setEndPartnerReasonOpen: (open: boolean) => void;
  leaveBusy: boolean;
  submitLeaveReason: (reason: { reasonCode: string; reasonText?: string }) => void;
  /** True while the leaver waits for partner Stay/End — hide partner modal on this device. */
  awaitingPartnerEnd?: boolean;
  liveLessonUx: LiveLessonUxApi;
  rejoinBlockedDismissed: boolean;
  setRejoinBlockedDismissed: (v: boolean) => void;
  timeWarningVisible: boolean;
  activeWarning: SessionWarningKind | null;
  setActiveWarning: (w: SessionWarningKind | null) => void;
  joinReadinessExtensionPreview: ExtensionPreview;
  ratingsOpen: boolean;
  openHandoff: () => void | Promise<void>;
  setRatingDoneThisSession: (v: boolean) => void;
  endedNotifiedRef: React.MutableRefObject<boolean>;
  wrapUpOpen: boolean;
  continueAfterWrapUp: () => void | Promise<void>;
  handoffOpen: boolean;
  setHandoffOpen: (open: boolean) => void;
  handoffLoading: boolean;
  handoffSummary: SessionHandoffSummary | null;
  ratingDoneThisSession: boolean;
  onExit: () => void;
  recordingSaving?: boolean;
  hadRecording?: boolean;
};

export function MeetingSessionModals(props: MeetingSessionModalsProps) {
  const queryClient = useQueryClient();
  const {
    lessonId,
    isTrainer,
    accountType,
    myId,
    peerId,
    peerDisplayName,
    authUser,
    session,
    pickerOpen,
    setPickerOpen,
    sessionBookingClips,
    selectedClips,
    handleClipsPicked,
    handleTraineeClipsPicked,
    screenshotSheetOpen,
    setScreenshotSheetOpen,
    screenshotDetailsOpen,
    setScreenshotDetailsOpen,
    pendingScreenshotKey,
    setPendingScreenshotKey,
    pendingScreenshotPreviewUri,
    setPendingScreenshotPreviewUri,
    onScreenshotCaptionQueuedChange,
    pendingScreenshotPreviewRef,
    screenshot,
    gamePlanOpen,
    setGamePlanOpen,
    gamePlanOpenedFromWrapUpRef,
    setWrapUpOpen,
    setRatingsOpen,
    traineeExtendOpen,
    setTraineeExtendOpen,
    lessonTimerRemainingSeconds,
    lessonTimerStatus,
    extensionFlow,
    departure,
    setPartnerStayedAfterDeparture,
    leaveReasonOpen,
    setLeaveReasonOpen,
    endPartnerReasonOpen,
    setEndPartnerReasonOpen,
    leaveBusy,
    submitLeaveReason,
    awaitingPartnerEnd = false,
    liveLessonUx,
    rejoinBlockedDismissed,
    setRejoinBlockedDismissed,
    timeWarningVisible,
    activeWarning,
    setActiveWarning,
    joinReadinessExtensionPreview,
    ratingsOpen,
    openHandoff,
    setRatingDoneThisSession,
    endedNotifiedRef,
    wrapUpOpen,
    continueAfterWrapUp,
    handoffOpen,
    setHandoffOpen,
    handoffLoading,
    handoffSummary,
    ratingDoneThisSession,
    onExit,
    recordingSaving = false,
    hadRecording = false,
  } = props;

  const extensionPrefetch = useExtensionPickerPrefetch(
    lessonId,
    !isTrainer,
    lessonTimerRemainingSeconds ?? null
  );

  const [postCallGamePlan, setPostCallGamePlan] = useState(false);
  const [captionQueued, setCaptionQueued] = useState(false);
  const leaveToPlansRef = useRef(false);

  const openPlansAfterLeave = () => {
    if (!leaveToPlansRef.current) return;
    leaveToPlansRef.current = false;
    onExit();
    // Wait until Main is committed. A microtask navigate replaces the Home
    // stack with Game Plans as its only route, and the Home tab then no-ops.
    setTimeout(() => navigateToMyLocker(), 0);
  };

  const trainerHasScreenshots =
    screenshot.hasCaptures ?? screenshot.screenshotKeys.length > 0;

  // Trainer post-call: skip wrap-up sheet → open PDF game plan immediately,
  // but only if the trainer actually took screenshots. Otherwise go straight to rating.
  useEffect(() => {
    if (!wrapUpOpen || !isTrainer) return;
    setWrapUpOpen(false);
    if (!trainerHasScreenshots) {
      void continueAfterWrapUp();
      return;
    }
    gamePlanOpenedFromWrapUpRef.current = true;
    setPostCallGamePlan(true);
    setGamePlanOpen(true);
  }, [
    wrapUpOpen,
    isTrainer,
    trainerHasScreenshots,
    continueAfterWrapUp,
    gamePlanOpenedFromWrapUpRef,
    setWrapUpOpen,
    setGamePlanOpen,
  ]);

  const finishPostCallGamePlan = () => {
    setGamePlanOpen(false);
    setPostCallGamePlan(false);
    if (gamePlanOpenedFromWrapUpRef.current) {
      gamePlanOpenedFromWrapUpRef.current = false;
      void continueAfterWrapUp();
    }
  };

  const [extensionWaitingCoachDismissed, setExtensionWaitingCoachDismissed] =
    useState(false);

  useEffect(() => {
    if (!liveLessonUx.showExtensionWaitingCoach) {
      setExtensionWaitingCoachDismissed(false);
    }
  }, [liveLessonUx.showExtensionWaitingCoach]);

  return (
    <>
      {postCallGamePlan || ratingsOpen ? (
        <Animated.View
          pointerEvents="none"
          entering={FadeIn.duration(durations.base)}
          exiting={FadeOut.duration(durations.fast)}
          style={styles.dim}
        />
      ) : null}
      <ClipPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        audience={isTrainer ? "trainer" : "trainee"}
        onDone={isTrainer ? handleClipsPicked : handleTraineeClipsPicked}
        bookingClips={sessionBookingClips}
        traineeId={
          isTrainer ? String(session?.trainee_info?._id ?? "") : undefined
        }
        sessionId={isTrainer ? String(lessonId ?? "") : undefined}
        selectedClipIds={selectedClips
          .map((c) => clipIdOf(c as any))
          .filter((id): id is string => !!id)}
      />

      {isTrainer ? (
        <>
          <SessionScreenshotSheet
            visible={screenshotSheetOpen}
            sessionId={lessonId}
            trainerId={myId}
            traineeId={peerId}
            extraKeys={screenshot.screenshotKeys}
            onClose={() => setScreenshotSheetOpen(false)}
          />
          {pendingScreenshotPreviewUri && !screenshotDetailsOpen && !captionQueued ? (
            <ScreenshotUploadChip
              previewUri={pendingScreenshotPreviewUri}
              uploading={!pendingScreenshotKey}
              onPress={() => setScreenshotDetailsOpen(true)}
            />
          ) : null}
          <SessionScreenshotDetailsModal
            visible={screenshotDetailsOpen}
            sessionId={lessonId}
            trainerId={myId}
            traineeId={peerId}
            imageKey={pendingScreenshotKey}
            uploadPending={screenshotDetailsOpen && !pendingScreenshotKey}
            previewUri={pendingScreenshotPreviewUri}
            onClose={(opts) => {
              setScreenshotDetailsOpen(false);
              // Caption save is still waiting on the background upload — don't
              // touch the pending key/preview or delete the local file it reads.
              if (opts?.keepPending) return;
              setPendingScreenshotKey(null);
              setPendingScreenshotPreviewUri(null);
              screenshot.disposePendingPreview?.();
            }}
            onQueuedSaveChange={(pending) => {
              setCaptionQueued(pending);
              onScreenshotCaptionQueuedChange?.(pending);
            }}
            onPreviewUriChange={(uri) => {
              const prev = pendingScreenshotPreviewRef.current;
              pendingScreenshotPreviewRef.current = uri;
              setPendingScreenshotPreviewUri(uri);
              if (!pendingScreenshotKey) {
                void screenshot.replacePendingUpload(uri);
                if (prev) void replaceQueuedUploadUri(prev, uri);
              }
            }}
            onImageKeyUpdated={(key) => setPendingScreenshotKey(key)}
            onSaved={() => {
              void screenshot.refreshScreenshots();
              // Gallery lives in game plan — don't interrupt after each shot.
            }}
          />
          <SessionGamePlanModal
            visible={gamePlanOpen}
            sessionId={lessonId}
            trainerId={myId}
            traineeId={peerId}
            extraKeys={screenshot.screenshotKeys}
            traineeName={peerDisplayName}
            trainerName={
              (authUser as { fullname?: string })?.fullname ??
              (authUser as { fullName?: string })?.fullName
            }
            postCallFlow={postCallGamePlan}
            onDiscard={finishPostCallGamePlan}
            onSaved={finishPostCallGamePlan}
            onClose={finishPostCallGamePlan}
          />
        </>
      ) : null}

      {!isTrainer && traineeExtendOpen ? (
        <SessionExtensionModal
          visible={traineeExtendOpen}
          sessionId={lessonId}
          trainerId={String(session?.trainer_id ?? session?.trainerId ?? "")}
          remainingSeconds={lessonTimerRemainingSeconds ?? null}
          flow={extensionFlow}
          extensionPrefetch={extensionPrefetch}
          onDismiss={() => setTraineeExtendOpen(false)}
          onAddFunds={(shortfall) => navigateToWalletTopUp(shortfall)}
        />
      ) : null}
      {isTrainer ? (
        <TrainerExtensionRequestModal
          flow={extensionFlow}
          traineeName={peerDisplayName}
        />
      ) : null}

      <SessionDepartureModal
        visible={
          !!departure.prompt &&
          !endPartnerReasonOpen &&
          !leaveReasonOpen &&
          !awaitingPartnerEnd &&
          !departure.responding
        }
        prompt={departure.prompt as any}
        isTrainer={isTrainer}
        responding={departure.responding}
        endBlockedHint={departure.endBlockedHint}
        notice={departure.respondError}
        autoStayMs={0}
        onStay={() => {
          reportOpsEvent({
            event_type: "SESSION_DEPARTURE_STAYED",
            category: "call",
            session_id: lessonId,
            title: "Partner chose to stay",
          });
          void departure.respond(false);
        }}
        onEndSession={() => {
          setEndPartnerReasonOpen(true);
        }}
      />

      {/* Unmount when closed — Android can leave an invisible Modal touch blocker. */}
      {leaveReasonOpen ? (
        <EarlyEndReasonModal
          visible
          role={isTrainer ? "trainer" : "trainee"}
          title="End Session Early?"
          subtitle="Please let us know why you're stopping."
          confirmLabel="Confirm & End Session"
          cancelLabel="Continue Session"
          busy={leaveBusy}
          onCancel={() => setLeaveReasonOpen(false)}
          onConfirm={submitLeaveReason}
        />
      ) : null}

      {endPartnerReasonOpen ? (
        <EarlyEndReasonModal
          visible
          role={isTrainer ? "trainer" : "trainee"}
          title="End Session Early?"
          subtitle="Please let us know why you're stopping."
          confirmLabel="Confirm & End Session"
          cancelLabel="Continue Session"
          busy={departure.responding}
          onCancel={() => {
            if (departure.responding) return;
            setEndPartnerReasonOpen(false);
          }}
          onConfirm={(reason) => {
            reportOpsEvent({
              event_type: "SESSION_DEPARTURE_ENDED",
              category: "call",
              session_id: lessonId,
              title: "Partner chose to end lesson",
            });
            setPartnerStayedAfterDeparture(false);
            // Keep this modal open until respond settles — closing early re-shows
            // SessionDepartureModal and looks like End is stuck (Android Modal race).
            // On failure it closes too: that modal shows the message and offers Stay.
            void Promise.resolve(departure.respond(true, reason)).then(() => {
              setEndPartnerReasonOpen(false);
            });
          }}
        />
      ) : null}

      <SessionRejoinBlockedModal
        visible={
          liveLessonUx.activeModal === "rejoin_blocked" && !rejoinBlockedDismissed
        }
        reason={liveLessonUx.rejoinBlockedReason ?? "You cannot rejoin this session."}
        onDismiss={() => {
          setRejoinBlockedDismissed(true);
          reportOpsEvent({
            event_type: "REJOIN_BLOCKED",
            category: "call",
            session_id: lessonId,
            title: "Rejoin blocked by schedule conflict",
          });
        }}
      />

      <ExtensionWaitingForCoachModal
        visible={
          liveLessonUx.showExtensionWaitingCoach &&
          !extensionWaitingCoachDismissed
        }
        onDismiss={() => setExtensionWaitingCoachDismissed(true)}
        onCancelRequest={() => {
          void extensionFlow.cancelRequest();
          setTraineeExtendOpen(false);
        }}
      />

      <SessionTimeWarningModal
        visible={timeWarningVisible}
        kind={activeWarning ?? "five"}
        audience={isTrainer ? "trainer" : "trainee"}
        canExtend={!isTrainer && (activeWarning === "two" || activeWarning === "five")}
        onExtend={() => {
          setActiveWarning(null);
          setTraineeExtendOpen(true);
        }}
        onQuickExtendTenMin={
          !isTrainer &&
          activeWarning === "two" &&
          joinReadinessExtensionPreview?.allowed
            ? async () => {
                setActiveWarning(null);
                try {
                  await extensionFlow.requestExtension(10);
                  setTraineeExtendOpen(true);
                } catch {
                  setTraineeExtendOpen(true);
                }
              }
            : undefined
        }
        quickExtendPrice={joinReadinessExtensionPreview?.amount}
        quickExtendCurrency="$"
        onDismiss={() => setActiveWarning(null)}
        autoDismissMs={5000}
      />

      <RatingsModal
        visible={ratingsOpen}
        onClose={() => {
          setRatingsOpen(false);
        }}
        onSkip={() => {
          if (!isTrainer && (endedNotifiedRef.current || lessonTimerStatus === "ended")) {
            void stashPendingSessionRating(lessonId);
          }
        }}
        onSubmitted={() => {
          void markSessionRatingShown(lessonId);
          patchSessionInQueryCaches(
            queryClient,
            lessonId,
            optimisticViewerRatingsPatch(session, isTrainer)
          );
          invalidateSessionsNow(queryClient);
          setRatingDoneThisSession(true);
          setRatingsOpen(false);
          void openHandoff();
        }}
        bookingId={lessonId}
        accountType={accountType}
        isFromCall
      />

      <SessionHandoffScreen
        visible={handoffOpen}
        loading={handoffLoading}
        summary={handoffSummary}
        isTrainer={isTrainer}
        ratingAlreadyDone={ratingDoneThisSession}
        recordingSaving={recordingSaving}
        hadRecording={hadRecording || recordingSaving}
        onRate={() => {
          setHandoffOpen(false);
          setRatingsOpen(true);
        }}
        onRetry={() => void openHandoff()}
        onRebook={
          !isTrainer && handoffSummary?.can_rebook && handoffSummary?.peer?._id
            ? () => {
                const suggestion = handoffSummary.rebook_suggestion;
                track("rebook_clicked", {
                  trainer_id: handoffSummary.peer!._id,
                  booking_id: handoffSummary.sessionId,
                  props: { source: "handoff", suggested: !!suggestion },
                });
                setHandoffOpen(false);
                onExit();
                navigateToBookTrainer(
                  handoffSummary.peer!._id,
                  suggestion
                    ? { startIso: suggestion.start_iso, durationMinutes: suggestion.duration_minutes }
                    : null
                );
              }
            : undefined
        }
        onDone={() => {
          leaveToPlansRef.current = true;
          setHandoffOpen(false);
          // Android can skip Modal onDismiss; don't leave the user on a closed sheet.
          setTimeout(openPlansAfterLeave, 400);
        }}
        onDismiss={openPlansAfterLeave}
      />
    </>
  );
}

const styles = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: meetingTheme.modalBackdrop,
    zIndex: 40,
  },
});
