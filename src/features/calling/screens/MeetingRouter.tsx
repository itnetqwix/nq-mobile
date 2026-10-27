import React, { Suspense, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import type { RootStackParamList } from "../../../navigation/types";
import { allowWebMeetingFallback, shouldUseNativeMeeting } from "../featureFlag";
import { NativeCallRequiredScreen } from "./NativeCallRequiredScreen";
import { MeetingSessionUnavailableGate } from "../meeting/MeetingPermissionGates";
import { PrecallLobbyScreen } from "./PrecallLobbyScreen";
import { setLastInterruptedSession } from "../callRejoinStore";
import { fetchSessionJoinReadiness } from "../sessionLiveApi";
import { SessionRejoinBlockedModal } from "../components/SessionRejoinBlockedModal";
import { meetingTheme } from "../meetingTheme";
import { durations } from "../../../theme/motion";
import { useReduceMotion } from "../../../lib/a11y";
import { isTerminalJoinCode } from "../joinReadinessUi";
import { ZizzyHost } from "../../ai/ZizzyHost";

type Props = NativeStackScreenProps<RootStackParamList, "Meeting">;

const LazyNativeMeetingScreen = React.lazy(() =>
  import("./NativeMeetingScreen")
    .then((mod) => {
      const Component = mod.NativeMeetingScreen;
      if (!Component) {
        throw new Error("NativeMeetingScreen export missing");
      }
      return { default: Component };
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      if (__DEV__) {
        console.warn("[MeetingRouter] Native meeting failed to load:", message, err);
      }
      return {
        default: function NativeMeetingLoadFailed(
          props: NativeStackScreenProps<RootStackParamList, "Meeting">
        ) {
          return <NativeCallRequiredScreen {...props} loadError={message} />;
        },
      };
    })
);

/** QA-only WebView path — lazy so Expo Go does not load WebView meeting by default. */
const LazyWebMeetingScreen = React.lazy(() =>
  import("../../meeting/screens/MeetingScreen").then((mod) => ({
    default: mod.MeetingScreen,
  }))
);

/**
 * Mobile lessons use native WebRTC only (NativeMeetingScreen).
 * Expo Go → NativeCallRequiredScreen (no embedded web meeting).
 */
export function MeetingRouter(props: Props) {
  const reduceMotion = useReduceMotion();
  const [useNative, setUseNative] = useState(shouldUseNativeMeeting());
  const webFallback = allowWebMeetingFallback();
  const lessonId = props.route?.params?.lessonId ?? "";
  const skipLobby = Boolean(
    (props.route?.params as { skipLobby?: boolean } | undefined)?.skipLobby
  );
  const [joined, setJoined] = useState(false);
  const [rejoinChecking, setRejoinChecking] = useState(skipLobby);
  const [rejoinError, setRejoinError] = useState<string | null>(null);
  const [rejoinBlockedReason, setRejoinBlockedReason] = useState<string | null>(null);
  const [rejoinUnavailable, setRejoinUnavailable] = useState(false);

  const enter = reduceMotion ? undefined : FadeIn.duration(durations.slow);
  const exit = reduceMotion ? undefined : FadeOut.duration(durations.base);

  useEffect(() => {
    setUseNative(shouldUseNativeMeeting());
  }, []);

  const runRejoinPreflight = () => {
    if (!lessonId) return;
    setRejoinChecking(true);
    setRejoinError(null);
    setRejoinBlockedReason(null);
    setRejoinUnavailable(false);
    void fetchSessionJoinReadiness(lessonId)
      .then((readiness) => {
        if (!readiness) {
          setRejoinError("Could not load session status. Try again.");
          return;
        }
        if (readiness.can_join === false) {
          if (readiness.join_code === "departure_rejoin_blocked") {
            setRejoinBlockedReason(
              readiness.join_block_reason ??
                "You have another session during this time and cannot rejoin."
            );
            return;
          }
          if (isTerminalJoinCode(readiness.join_code)) {
            setRejoinUnavailable(true);
            return;
          }
          setRejoinError(
            readiness.join_block_reason ?? "This session is not ready to join."
          );
          return;
        }
        if (readiness.call_slot?.canJoin === false && !readiness.call_slot?.canTakeOver) {
          setRejoinError(
            "This lesson is already open on another device. Close it there, then tap Retry."
          );
          return;
        }
        setLastInterruptedSession(null);
        setJoined(true);
      })
      .catch(() => {
        setRejoinError(
          "Could not verify this device for the lesson. Check your connection and try again."
        );
      })
      .finally(() => {
        setRejoinChecking(false);
      });
  };

  useEffect(() => {
    if (!skipLobby || !lessonId) return;
    runRejoinPreflight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, skipLobby]);

  if (skipLobby && rejoinChecking) {
    return <LoaderFallback />;
  }

  if (skipLobby && rejoinBlockedReason) {
    return (
      <>
        <LoaderFallback />
        <SessionRejoinBlockedModal
          visible
          reason={rejoinBlockedReason}
          onDismiss={() => props.navigation.goBack()}
        />
      </>
    );
  }

  if (skipLobby && rejoinUnavailable) {
    return <MeetingSessionUnavailableGate onGoHome={() => props.navigation.goBack()} />;
  }

  if (skipLobby && rejoinError) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.errorText}>{rejoinError}</Text>
        <Pressable style={styles.retryBtn} onPress={runRejoinPreflight}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
        <Pressable
          style={[styles.retryBtn, styles.cancelBtn]}
          onPress={() => props.navigation.goBack()}
        >
          <Text style={styles.retryText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  if (!joined && lessonId) {
    return (
      <View style={styles.fill}>
        <Animated.View key="lobby" entering={enter} exiting={exit} style={styles.fill}>
          <PrecallLobbyScreen
            lessonId={lessonId}
            onJoin={(prefs) => {
              setLastInterruptedSession(null);
              props.navigation.setParams({
                joinAudioOnly: !!prefs.joinAudioOnly,
                startWithMicOff: !!prefs.startWithMicOff,
                startWithCameraOff: !!prefs.startWithCameraOff,
              });
              setJoined(true);
            }}
            onCancel={() => props.navigation.goBack()}
          />
        </Animated.View>
        <ZizzyHost host="meeting" screenId="live-lobby" sessionId={lessonId} />
      </View>
    );
  }

  if (useNative) {
    return (
      <View style={styles.fill}>
        <Animated.View key="meeting-native" entering={enter} style={styles.fill}>
          <Suspense fallback={<LoaderFallback />}>
            <LazyNativeMeetingScreen {...props} />
          </Suspense>
        </Animated.View>
        {lessonId ? <ZizzyHost host="meeting" screenId="live-lesson" sessionId={lessonId} /> : null}
      </View>
    );
  }

  if (webFallback) {
    return (
      <View style={styles.fill}>
        <Animated.View key="meeting-web" entering={enter} style={styles.fill}>
          <Suspense fallback={<LoaderFallback />}>
            <LazyWebMeetingScreen {...props} />
          </Suspense>
        </Animated.View>
        {lessonId ? <ZizzyHost host="meeting" screenId="live-lesson" sessionId={lessonId} /> : null}
      </View>
    );
  }

  return <NativeCallRequiredScreen {...props} />;
}

function LoaderFallback() {
  return (
    <View style={styles.fallback}>
      <ActivityIndicator size="large" color={meetingTheme.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fallback: {
    flex: 1,
    backgroundColor: meetingTheme.stage,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  errorText: {
    color: meetingTheme.text,
    fontSize: 15,
    textAlign: "center",
    lineHeight: 22,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: meetingTheme.controlBg,
  },
  cancelBtn: {
    backgroundColor: "transparent",
  },
  retryText: {
    color: meetingTheme.text,
    fontSize: 15,
    fontWeight: "600",
  },
});
