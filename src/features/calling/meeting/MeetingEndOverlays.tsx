import React from "react";

import { ReconnectFailedOverlay } from "../components/ReconnectFailedOverlay";
import { SessionEndedNoticeSheet } from "../components/SessionEndedNoticeSheet";
import {
  MeetingErrorBanner,
  MeetingInitiatorWaitingOverlay,
  MeetingPartnerStayedBanner,
  MeetingWaitingAfterDeclineBanner,
} from "./MeetingInlineBanners";
import { MeetingSessionModals } from "./MeetingSessionModals";

type MeetingEndOverlaysProps = React.ComponentProps<typeof MeetingSessionModals> & {
  reconnectFailed: boolean;
  handleReconnectFailedRejoin: () => void;
  handleReconnectFailedLeave: () => void;
  lastError: string | null;
  lastErrorCanRetry?: boolean;
  errorBannerDismissed: boolean;
  chromeTop: number;
  joinDeniedCanTakeOver: boolean;
  requestCallTakeover: () => void;
  setErrorBannerDismissed: (v: boolean) => void;
  clearLastError: () => void;
  retryEngine: () => void;
  endedNotice: { reason: { code: string; text: string | null } | null } | null;
  lessonId: string;
  isTrainer: boolean;
  peerDisplayName: string;
  dismissEndedNotice: () => void;
  partnerStayedAfterDeparture: boolean;
  departure: {
    prompt: unknown;
    showWaitingBanner: boolean;
    rejoinSecondsLeft: number;
    showConcernButton?: boolean;
    raisingConcern?: boolean;
    status?: { concernRaisedAt?: string | null };
    raiseConcern: () => Promise<void>;
  };
  awaitingPartnerEnd: boolean;
  postCallFlowStarted: boolean;
  onPartnerStayedLeave: () => void;
  initiatorCanSkipWaiting: boolean;
  skipWaitingAndEnd: () => void;
};

export function MeetingEndOverlays({
  reconnectFailed,
  handleReconnectFailedRejoin,
  handleReconnectFailedLeave,
  lastError,
  lastErrorCanRetry,
  errorBannerDismissed,
  chromeTop,
  joinDeniedCanTakeOver,
  requestCallTakeover,
  setErrorBannerDismissed,
  clearLastError,
  retryEngine,
  endedNotice,
  lessonId,
  isTrainer,
  peerDisplayName,
  dismissEndedNotice,
  partnerStayedAfterDeparture,
  departure,
  awaitingPartnerEnd,
  postCallFlowStarted,
  onPartnerStayedLeave,
  initiatorCanSkipWaiting,
  skipWaitingAndEnd,
  ...sessionModalsProps
}: MeetingEndOverlaysProps) {
  return (
    <>
      {reconnectFailed ? (
        <ReconnectFailedOverlay
          onRejoin={handleReconnectFailedRejoin}
          onLeave={handleReconnectFailedLeave}
        />
      ) : null}

      {lastError && !errorBannerDismissed ? (
        <MeetingErrorBanner
          top={chromeTop + (reconnectFailed ? 56 : 8)}
          lastError={lastError}
          joinDeniedCanTakeOver={!!joinDeniedCanTakeOver}
          canRetry={!!lastErrorCanRetry}
          onTakeOver={requestCallTakeover}
          onRetry={retryEngine}
          onDismiss={() => {
            setErrorBannerDismissed(true);
            clearLastError();
          }}
        />
      ) : null}

      <SessionEndedNoticeSheet
        visible={!!endedNotice}
        lessonId={lessonId}
        role={isTrainer ? "trainer" : "trainee"}
        peerName={peerDisplayName}
        reason={endedNotice?.reason ?? null}
        onContinue={dismissEndedNotice}
      />

      <MeetingSessionModals
        lessonId={lessonId}
        isTrainer={isTrainer}
        peerDisplayName={peerDisplayName}
        departure={departure as React.ComponentProps<typeof MeetingSessionModals>["departure"]}
        {...sessionModalsProps}
      />

      {partnerStayedAfterDeparture && !departure.prompt && !awaitingPartnerEnd ? (
        <MeetingPartnerStayedBanner
          isTrainer={isTrainer}
          onLeave={onPartnerStayedLeave}
        />
      ) : null}

      {awaitingPartnerEnd && !departure.prompt && !postCallFlowStarted ? (
        <MeetingInitiatorWaitingOverlay
          isTrainer={isTrainer}
          canSkipWaiting={initiatorCanSkipWaiting}
          onContinue={skipWaitingAndEnd}
        />
      ) : null}

      {departure.showWaitingBanner ? (
        <MeetingWaitingAfterDeclineBanner
          partnerName={peerDisplayName}
          rejoinSecondsLeft={departure.rejoinSecondsLeft}
          showConcernButton={!!departure.showConcernButton}
          raisingConcern={!!departure.raisingConcern}
          concernRaisedAt={departure.status?.concernRaisedAt}
          onRaiseConcern={() => void departure.raiseConcern()}
        />
      ) : null}
    </>
  );
}
