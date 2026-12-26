import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";

import type { RootStackParamList } from "../../../navigation/types";
import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { queryKeys } from "../../../lib/queryKeys";
import { parseIceServersFromSession } from "../meetingIceServers";
import { sanitizeIceServers } from "../iceServers";
import { CallSlotTakenOverModal } from "../components/CallSlotTakenOverModal";
import { fetchSessionJoinReadiness } from "../sessionLiveApi";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { CallProvider } from "../CallContext";
import { ensureCallPermissions, ensureCallPermissionsAudioOnly } from "../permissions";
import type { CallParticipant, SessionRole } from "../types";
import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
  useNotifications,
} from "../../notifications/NotificationContext";
import {
  MeetingConnectingGate,
  MeetingPermissionsDeniedGate,
  MeetingSessionUnavailableGate,
} from "../meeting/MeetingPermissionGates";
import { MeetingSurface } from "../meeting/MeetingSurface";
import {
  useSessionLookup,
  type SessionRow,
} from "../meeting/useSessionLookup";
import { getCallPreferences, hydrateCallPreferences } from "../callPreferences";
import { getActiveCallLesson, startCallHeartbeat } from "../callRejoinStore";
import { reportLiveLessonIncident } from "../reportLiveLessonIncident";
import { useSocket } from "../../socket/SocketContext";

type Props = NativeStackScreenProps<RootStackParamList, "Meeting">;

export function NativeMeetingScreen({ navigation, route }: Props) {
  const {
    lessonId,
    joinAudioOnly: joinAudioOnlyParam,
    startWithMicOff: startWithMicOffParam,
    startWithCameraOff: startWithCameraOffParam,
    skipLobby,
  } = route.params ?? {};
  const [mediaPrefsReady, setMediaPrefsReady] = useState(!skipLobby);
  const [resolvedMicOff, setResolvedMicOff] = useState(
    () => !!startWithMicOffParam
  );
  const [resolvedCameraOff, setResolvedCameraOff] = useState(
    () => !!(joinAudioOnlyParam || startWithCameraOffParam)
  );

  useEffect(() => {
    if (!skipLobby) return;
    let cancelled = false;
    void hydrateCallPreferences().then((prefs) => {
      if (cancelled) return;
      setResolvedMicOff(!prefs.defaultMicOn);
      setResolvedCameraOff(
        prefs.joinAudioOnly || !prefs.defaultCameraOn
      );
      setMediaPrefsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [skipLobby]);

  const startWithMicOff =
    startWithMicOffParam ?? (skipLobby ? resolvedMicOff : false);
  const startWithCameraOff =
    Boolean(joinAudioOnlyParam || startWithCameraOffParam) ||
    (skipLobby ? resolvedCameraOff : false);
  const { accountType, user } = useAuth();
  const { socket } = useSocket();
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const roleRef = useRef<SessionRole>("Trainee");
  const { session, isLoading } = useSessionLookup(lessonId ?? "");
  const { pushLocalToast, clearToasts } = useNotifications();
  const [permState, setPermState] = useState<
    "checking" | "granted" | "denied"
  >("checking");
  const [slotTakenOverOpen, setSlotTakenOverOpen] = useState(false);

  const requestPermissions = useCallback(async () => {
    setPermState("checking");
    const audioOnlyJoin =
      Boolean(joinAudioOnlyParam || startWithCameraOffParam) ||
      (skipLobby && getCallPreferences().joinAudioOnly);
    const result = audioOnlyJoin
      ? await ensureCallPermissionsAudioOnly()
      : await ensureCallPermissions();
    setPermState(result.allGranted ? "granted" : "denied");
  }, [joinAudioOnlyParam, skipLobby, startWithCameraOffParam]);

  useEffect(() => {
    void requestPermissions();
  }, [requestPermissions]);

  useEffect(() => {
    clearToasts();
  }, [clearToasts]);

  /** When the trainer ends the call we want the PDF game-plan / ratings modal
   *  to render BEFORE navigating away. `postCallActiveRef` is flipped by
   *  `MeetingSurface` when it opens the post-call flow so the CallContext's
   *  `onEnded` (engine teardown) doesn't yank us back to Home prematurely. */
  const postCallActiveRef = useRef(false);
  /** Initiator tapped End — wait for partner departure response before going home. */
  const awaitingDepartureRef = useRef(false);
  /**
   * Set when the PEER explicitly presses "End call". In this case
   * the trainee should NOT be navigated home — MeetingSurface will open their
   * post-call flow (ratings + handoff). We only stash a drop record when a
   * call tears down for unknown reasons (ICE failure etc.), not a clean end.
   */
  const peerEndedCallRef = useRef(false);
  const [peerEndedCall, setPeerEndedCall] = useState(false);
  const peerNameRef = useRef<string | undefined>(undefined);
  const stopHeartbeatRef = useRef<(() => void) | null>(null);
  const goHome = useCallback(() => {
    postCallActiveRef.current = false;
    navigation.reset({ index: 0, routes: [{ name: "Main" }] });
  }, [navigation]);
  const onDepartureInitiated = useCallback(() => {
    awaitingDepartureRef.current = true;
  }, []);
  const onDepartureRefused = useCallback(() => {
    awaitingDepartureRef.current = false;
  }, []);

  const handleCallEnded = useCallback(() => {
    if (awaitingDepartureRef.current) {
      return;
    }
    if (postCallActiveRef.current) {
      /**
       * Post-call flow is currently open (ratings / game-plan / handoff modals
       * are visible). Don't navigate away — the modals call goHome() themselves
       * via onDone / onExit once the user finishes. Navigating here would
       * unmount everything before the user sees the post-call UI.
       */
      return;
    }
    if (peerEndedCallRef.current) {
      /**
       * Peer (trainer) explicitly ended the lesson. MeetingSurface is already
       * opening the post-call flow via onPeerEndedLesson — don't navigate home
       * here; let the user complete their ratings and handoff normally.
       */
      return;
    }
    /**
     * Engine torn down without the post-call flow ever opening → almost
     * always a drop (ICE failure, app killed mid-call, peer crashed). We
     * stash a rejoin record so the dashboard banner can offer one-tap
     * re-entry. `setLastInterruptedSession` debounces stale records on
     * its own.
     */
    const stillLive = !!getActiveCallLesson();
    stopHeartbeatRef.current?.();
    if (stillLive) {
      reportLiveLessonIncident({
        sessionId: String(lessonId),
        reason: "drop",
        message: "Call ended without a clean end — app crash, force-close, or peer drop",
        role: roleRef.current,
        socket: socketRef.current,
      });
      try {
        const { setLastInterruptedSession } = require("../callRejoinStore");
        setLastInterruptedSession({
          lessonId: String(lessonId),
          partnerName: peerNameRef.current,
          endedReason: "drop",
          endedAt: Date.now(),
        });
      } catch {
        /* noop */
      }
    }
    goHome();
  }, [goHome, lessonId]);
  const beginPostCallFlow = useCallback(() => {
    awaitingDepartureRef.current = false;
    postCallActiveRef.current = true;
    stopHeartbeatRef.current?.();
    try {
      const { setLastInterruptedSession } = require("../callRejoinStore");
      setLastInterruptedSession(null);
    } catch {
      /* noop */
    }
  }, []);

  const role: SessionRole = useMemo(() => {
    if (accountType === AccountType.TRAINER) return "Trainer";
    if (accountType === AccountType.TRAINEE) return "Trainee";
    const uid = String((user as Record<string, unknown>)?._id ?? "");
    if (session && uid) {
      const trainerId = String(
        (session as SessionRow).trainer_id ??
          (session as SessionRow).trainer_info?._id ??
          ""
      );
      if (trainerId && trainerId === uid) return "Trainer";
    }
    return "Trainee";
  }, [accountType, session, user]);
  roleRef.current = role;

  const me: CallParticipant | null = useMemo(() => {
    if (!user) return null;
    const u = user as Record<string, any>;
    return {
      _id: String(u._id ?? u.id ?? ""),
      fullname: u.fullname ?? u.fullName,
      fullName: u.fullName ?? u.fullname,
      profile_picture: getS3ImageUrl(u.profile_picture) || undefined,
    };
  }, [user]);

  const peer: CallParticipant | null = useMemo(() => {
    if (!session) return null;
    const other =
      role === "Trainer" ? session.trainee_info : session.trainer_info;
    if (!other?._id) return null;
    return {
      _id: String(other._id),
      fullname: other.fullname,
      fullName: other.fullName,
      profile_picture: getS3ImageUrl(other.profile_picture) || undefined,
    };
  }, [session, role]);

  const { data: joinReadinessForIce, isFetched: joinReadinessFetched } = useQuery({
    queryKey: queryKeys.sessions.joinReadiness(lessonId),
    queryFn: () => fetchSessionJoinReadiness(lessonId),
    staleTime: 60_000,
  });

  const iceServers = useMemo(() => {
    const fromReadiness = (joinReadinessForIce?.iceServers ?? []) as import("../types").IceServer[];
    const raw =
      fromReadiness.length > 0 ? fromReadiness : parseIceServersFromSession(session);
    return raw ? sanitizeIceServers(raw) : undefined;
  }, [joinReadinessForIce, session]);

  useEffect(() => {
    peerNameRef.current = peer?.fullname ?? peer?.fullName ?? undefined;
  }, [peer]);

  /**
   * Heartbeat only while the call is actually live (past loading/permission
   * gates, peer resolved, CallProvider about to mount). Stopped on unmount
   * as a safety net for any exit path that didn't already stop it above —
   * left running only if the app itself dies before this cleanup can run.
   */
  useEffect(() => {
    if (
      !peer ||
      !lessonId ||
      isLoading ||
      permState !== "granted" ||
      !me ||
      !mediaPrefsReady
    ) {
      return;
    }
    const stop = startCallHeartbeat(String(lessonId), peerNameRef.current);
    stopHeartbeatRef.current = stop;
    return () => {
      stop();
      if (stopHeartbeatRef.current === stop) stopHeartbeatRef.current = null;
    };
  }, [isLoading, lessonId, mediaPrefsReady, me, peer, permState]);

  if (
    isLoading ||
    permState === "checking" ||
    !me ||
    !mediaPrefsReady ||
    !joinReadinessFetched
  ) {
    return <MeetingConnectingGate />;
  }

  if (permState === "denied") {
    return <MeetingPermissionsDeniedGate onRetry={requestPermissions} />;
  }

  if (!peer) {
    return <MeetingSessionUnavailableGate onGoHome={goHome} />;
  }

  const peerDisplayName =
    peer?.fullname ?? peer?.fullName ?? "Your partner";

  return (
    <>
      <CallProvider
        sessionId={lessonId}
        fromUser={me}
        toUser={peer}
        role={role}
        iceServers={iceServers}
        media={joinReadinessForIce?.media === "livekit" ? "livekit" : "p2p"}
        startWithCameraOff={startWithCameraOff}
        startWithMicOff={startWithMicOff}
        onEnded={handleCallEnded}
        onPeerJoined={() => {
          /* Join UX: MeetingPeerJoinedToast only (deduped in CallContext). */
        }}
        onPeerDisconnected={() => {
          /* Disconnect UX: presence banner + meetingStatusBanner only (no toast). */
        }}
        onPeerLeft={() => {
          peerEndedCallRef.current = true;
          setPeerEndedCall(true);
          pushLocalToast({
            title: NOTIFICATION_TITLES.peerLeftCall,
            description: `${peerDisplayName} ended the call. You'll be asked whether to end the session.`,
            type: NOTIFICATION_TYPES.TRANSCATIONAL,
            persistInInbox: true,
          });
        }}
        onSlotTakenOver={() => {
          setSlotTakenOverOpen(true);
        }}
      >
        <MeetingSurface
          lessonId={lessonId}
          session={session}
          isTrainer={role === "Trainer"}
          accountType={accountType}
          onExit={goHome}
          onRejoinLesson={() => {
            navigation.replace("Meeting", {
              lessonId: String(lessonId),
              skipLobby: true,
            });
          }}
          onPostCallFlowStart={beginPostCallFlow}
          onDepartureInitiated={onDepartureInitiated}
          onDepartureRefused={onDepartureRefused}
          peerEndedCall={peerEndedCall}
          myId={me._id}
          peerId={peer._id}
          peerDisplayName={peerDisplayName}
        />
      </CallProvider>
      <CallSlotTakenOverModal
        visible={slotTakenOverOpen}
        onExit={goHome}
      />
    </>
  );
}
