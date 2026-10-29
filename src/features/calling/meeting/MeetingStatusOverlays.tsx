import React, { useCallback } from "react";
import { Text, View } from "react-native";

import { GamePlanStatusPill } from "../components/GamePlanStatusPill";
import { MeetingJoinBanner } from "../components/MeetingJoinBanner";
import { MeetingPeerJoinedToast } from "../components/MeetingPeerJoinedToast";
import { NetworkLessonBanner } from "../components/NetworkLessonBanner";
import { navigateToMyLocker } from "../../../navigation/navigationRef";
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
    markManualVideoRestore: () => void;
  };
  partnerQualityLabel: string | undefined;
  networkBannerTop: number;
  setNetworkBannerDismissed: (v: boolean) => void;
  cameraEnabled: boolean;
  toggleCamera: () => void;
  meetingStatusBannerVisible: boolean;
  /** Leave / post-call owns the screen — suppress network toast spam. */
  suppressNetworkBanner?: boolean;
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
  meetingStatusBannerVisible,
  suppressNetworkBanner = false,
}: MeetingStatusOverlaysProps) {
  const joinBannerVisible = !!(meetingStatusBanner && !statusBannerDismissed);
  // Below the timer row and the connection-quality pill (MeetingChrome topChrome + 38).
  const readinessTop = chromeTop + 76;
  const joinBannerTop = readinessBanner ? readinessTop + 52 : readinessTop;

  const onDismissNetworkBanner = useCallback(() => {
    setNetworkBannerDismissed(true);
  }, [setNetworkBannerDismissed]);

  const onTurnVideoBackOn = useCallback(() => {
    networkAdaptive.markManualVideoRestore();
    if (!cameraEnabled) toggleCamera();
  }, [networkAdaptive, cameraEnabled, toggleCamera]);

  const showNetworkBanner =
    partnerInSession &&
    bothJoined &&
    !suppressNetworkBanner &&
    (networkAdaptive.mode === "offline" || !networkBannerDismissed);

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
          // Keep this below the top tool row and quality chip.
          style={[meetingSurfaceStyles.peerScreenshotChip, { top: chromeTop + 92 }]}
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
          loading
          topOffset={readinessTop}
        />
      ) : null}

      {joinBannerVisible ? (
        <MeetingJoinBanner
          message={meetingStatusBanner!.message}
          variant={meetingStatusBanner!.variant}
          loading={
            meetingStatusBanner!.variant === "info" &&
            /waiting|joining|connecting/i.test(meetingStatusBanner!.message)
          }
          topOffset={joinBannerTop}
          onDismiss={() => setStatusBannerDismissed(true)}
        />
      ) : null}

      {showNetworkBanner ? (
        <NetworkLessonBanner
          mode={networkAdaptive.mode as any}
          videoPausedForNetwork={networkAdaptive.videoPausedForNetwork}
          partnerQualityLabel={partnerQualityLabel}
          topOffset={networkBannerTop}
          onDismiss={onDismissNetworkBanner}
          onTurnVideoBackOn={onTurnVideoBackOn}
        />
      ) : null}

      <MeetingPeerJoinedToast
        topOffset={chromeTop + (meetingStatusBannerVisible ? 138 : 76)}
      />
    </>
  );
}
