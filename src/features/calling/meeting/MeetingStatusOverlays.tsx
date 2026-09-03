import React from "react";
import { Text, View } from "react-native";

import { GamePlanStatusPill } from "../components/GamePlanStatusPill";
import { MeetingJoinBanner } from "../components/MeetingJoinBanner";
import { MeetingPaymentSummaryChip } from "../components/MeetingPaymentSummaryChip";
import { MeetingPeerJoinedToast } from "../components/MeetingPeerJoinedToast";
import { NetworkLessonBanner } from "../components/NetworkLessonBanner";
import { navigateToMyLocker } from "../../../navigation/navigationRef";
import type { EscrowMilestone } from "../escrowMilestone";
import { meetingSurfaceStyles } from "./MeetingSurface.styles";

type MeetingStatusOverlaysProps = {
  isTrainer: boolean;
  gamePlanBanner: { title: string; subtitle: string } | null;
  setGamePlanBanner: (v: null) => void;
  peerCapturing: boolean;
  chromeTop: number;
  meetingStatusBanner: { message: string; variant: "info" | "success" | "warning" } | null;
  statusBannerDismissed: boolean;
  setStatusBannerDismissed: (v: boolean) => void;
  /** Pre-LIVE clip readiness / countdown — non-dismissible, both roles. */
  readinessBanner?: string | null;
  partnerInSession: boolean;
  bothJoined: boolean;
  networkBannerDismissed: boolean;
  networkAdaptive: {
    mode: string;
    videoPausedForNetwork: boolean;
    usingRelay: boolean;
    markManualVideoRestore: () => void;
  };
  partnerQualityLabel: string | undefined;
  networkBannerTop: number;
  setNetworkBannerDismissed: (v: boolean) => void;
  cameraEnabled: boolean;
  toggleCamera: () => void;
  lessonId: string;
  escrowMilestone: EscrowMilestone | null;
  meetingStatusBannerVisible: boolean;
  stackedBannerExtra: number;
};

export function MeetingStatusOverlays({
  isTrainer,
  gamePlanBanner,
  setGamePlanBanner,
  peerCapturing,
  chromeTop,
  meetingStatusBanner,
  statusBannerDismissed,
  setStatusBannerDismissed,
  readinessBanner = null,
  partnerInSession,
  bothJoined,
  networkBannerDismissed,
  networkAdaptive,
  partnerQualityLabel,
  networkBannerTop,
  setNetworkBannerDismissed,
  cameraEnabled,
  toggleCamera,
  lessonId,
  escrowMilestone,
  meetingStatusBannerVisible,
  stackedBannerExtra,
}: MeetingStatusOverlaysProps) {
  const joinBannerVisible = !!(meetingStatusBanner && !statusBannerDismissed);
  const readinessTop = chromeTop + 48;
  const joinBannerTop = readinessBanner ? readinessTop + 52 : readinessTop;

  return (
    <>
      {gamePlanBanner && !isTrainer ? (
        <GamePlanStatusPill
          title={gamePlanBanner.title}
          subtitle={gamePlanBanner.subtitle}
          onPress={() => {
            setGamePlanBanner(null);
            navigateToMyLocker();
          }}
          onDismiss={() => setGamePlanBanner(null)}
        />
      ) : null}

      {!isTrainer && peerCapturing ? (
        <View
          pointerEvents="none"
          // Offset below the connection-quality pill (~38px) so they don't collide
          style={[meetingSurfaceStyles.peerScreenshotChip, { top: chromeTop + 46 }]}
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
        >
          <Text style={meetingSurfaceStyles.peerScreenshotChipText} numberOfLines={2}>
            Expert is updating your game plan
          </Text>
        </View>
      ) : null}

      {readinessBanner ? (
        <MeetingJoinBanner
          message={readinessBanner}
          variant="info"
          topOffset={readinessTop}
        />
      ) : null}

      {joinBannerVisible ? (
        <MeetingJoinBanner
          message={meetingStatusBanner!.message}
          variant={meetingStatusBanner!.variant}
          topOffset={joinBannerTop}
          onDismiss={() => setStatusBannerDismissed(true)}
        />
      ) : null}

      {partnerInSession && bothJoined && !networkBannerDismissed ? (
        <NetworkLessonBanner
          mode={networkAdaptive.mode as any}
          videoPausedForNetwork={networkAdaptive.videoPausedForNetwork}
          partnerQualityLabel={partnerQualityLabel}
          usingRelay={networkAdaptive.usingRelay}
          topOffset={networkBannerTop}
          onDismiss={() => setNetworkBannerDismissed(true)}
          onTurnVideoBackOn={() => {
            networkAdaptive.markManualVideoRestore();
            if (!cameraEnabled) toggleCamera();
          }}
        />
      ) : null}

      {!isTrainer && partnerInSession ? (
        <MeetingPaymentSummaryChip
          sessionId={lessonId}
          enabled={partnerInSession}
          escrowMilestone={escrowMilestone}
          topOffset={
            chromeTop +
            (meetingStatusBannerVisible ? 108 : 56) +
            stackedBannerExtra +
            44
          }
        />
      ) : null}

      <MeetingPeerJoinedToast
        topOffset={chromeTop + (meetingStatusBannerVisible ? 108 : 48)}
      />
    </>
  );
}
