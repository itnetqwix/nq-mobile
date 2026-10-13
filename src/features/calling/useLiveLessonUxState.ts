import type { MeetingStatusBanner } from "./meetingUx";
import { resolveMeetingStatusBanner } from "./meetingUx";
import type { SessionPresenceState } from "./useSessionPresence";
import type { SessionDeparturePrompt } from "./useSessionDeparture";
import type { ExtensionPhase } from "./useSessionExtensionFlow";
import { getRoleTerm } from "../../lib/intl/terminology";

export type LiveLessonModalKind =
  | "departure_prompt"
  | "rejoin_blocked"
  | "extension_waiting_coach"
  | null;

export type LiveLessonUxState = {
  statusBanner: MeetingStatusBanner;
  /** Peer is in the lesson, camera not off, but their video hasn't arrived yet. */
  remoteVideoConnecting: boolean;
  timerHint: string | null;
  activeModal: LiveLessonModalKind;
  rejoinBlockedReason: string | null;
  showExtensionWaitingCoach: boolean;
  departureRejoinCountdown: number | null;
};

type Args = {
  cameraRevoked: boolean;
  partnerReconnecting: boolean;
  partnerInSession: boolean;
  hasRemoteStream: boolean;
  /** Peer turned their camera off — nothing is "connecting". */
  remoteCameraOff?: boolean;
  partnerDisconnected: boolean;
  peerDisplayName: string;
  isTrainer: boolean;
  presence: SessionPresenceState;
  bothJoined: boolean;
  networkOnline: boolean;
  lessonTimer: {
    status: string;
    pauseReason: string | null;
    remainingSeconds: number;
    /** Seconds left in the post-0:00 extension grace (null when not in grace). */
    graceSecondsLeft?: number | null;
  };
  extensionPhase: ExtensionPhase;
  departurePrompt: SessionDeparturePrompt | null;
  departureWaitingAfterDecline: boolean;
  departureRejoinSecondsLeft: number | null;
  socketReconnectFailed: boolean;
  joinBlockReason?: string | null;
  joinCode?: string | null;
  /** When true, skip in-meeting rejoin_blocked (lobby/rejoin entry still uses it). */
  suppressRejoinBlockedModal?: boolean;
};

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Central live-lesson UX: one banner + one modal priority queue. */
export function useLiveLessonUxState(input: Args): LiveLessonUxState {
  const {
    cameraRevoked,
    partnerReconnecting,
    partnerInSession,
    hasRemoteStream,
    partnerDisconnected,
    peerDisplayName,
    isTrainer,
    presence,
    bothJoined,
    networkOnline,
    lessonTimer,
    extensionPhase,
    departurePrompt,
    departureWaitingAfterDecline,
    departureRejoinSecondsLeft,
    socketReconnectFailed,
    joinBlockReason,
    joinCode,
    suppressRejoinBlockedModal = false,
  } = input;

  const inExtensionGrace =
    lessonTimer.status === "paused" && lessonTimer.pauseReason === "extension_grace";
  const graceClock =
    lessonTimer.graceSecondsLeft != null ? ` (${formatCountdown(lessonTimer.graceSecondsLeft)})` : "";
  const graceHint = inExtensionGrace
    ? isTrainer
      ? `Time is up — waiting for the ${getRoleTerm("trainee")} to extend${graceClock}`
      : `Time is up — extend now or the lesson ends${graceClock}`
    : null;

  const extensionPausedHint =
    graceHint ??
    (lessonTimer.status === "paused" &&
    (lessonTimer.pauseReason === "extension_accepted" ||
      lessonTimer.pauseReason === "extension" ||
      lessonTimer.pauseReason === "extension_pending")
      ? "Paused — Enthusiast is paying to extend"
      : null);

  const departurePresenceHint =
    departureWaitingAfterDecline && !isTrainer
      ? departureRejoinSecondsLeft != null && departureRejoinSecondsLeft > 0
        ? `Coach left — rejoin window ${formatCountdown(departureRejoinSecondsLeft)}`
        : departureRejoinSecondsLeft === 0
          ? "Rejoin window closed — you can report a concern"
          : "Coach left — waiting for rejoin"
      : null;

  const statusBanner = resolveMeetingStatusBanner({
    cameraRevoked,
    partnerReconnecting,
    partnerDisconnected,
    partnerInSession,
    hasRemoteStream,
    peerDisplayName,
    isTrainer,
    trainerConnected: presence.trainerConnected,
    traineeConnected: presence.traineeConnected,
    bothJoined,
    presenceMessage:
      partnerInSession && !departurePresenceHint ? presence.presenceMessage : departurePresenceHint,
    presenceVariant: departurePresenceHint ? "warning" : presence.presenceVariant,
    extensionPausedHint,
    networkOffline: !networkOnline && partnerInSession,
  });

  const timerHint = (() => {
    if (graceHint) return graceHint;
    if (
      lessonTimer.status === "paused" &&
      (lessonTimer.pauseReason === "extension_accepted" ||
        lessonTimer.pauseReason === "extension" ||
        lessonTimer.pauseReason === "extension_pending")
    ) {
      return "Paused — Enthusiast is paying to extend";
    }
    if (lessonTimer.pauseReason === "trainer_left" || presence.partnerLeftKind === "trainer") {
      if (lessonTimer.status === "paused") {
        return `Paused — ${getRoleTerm("trainer").toLowerCase()} disconnected`;
      }
    }
    if (
      lessonTimer.pauseReason === "trainee_disconnected" &&
      lessonTimer.status === "paused"
    ) {
      // Legacy pause reason — new policy does not pause on trainee leave.
      return `${getRoleTerm("trainee")} disconnected — waiting for rejoin`;
    }
    if (
      (lessonTimer.pauseReason === "trainee_left" ||
        presence.partnerLeftKind === "trainee") &&
      lessonTimer.status !== "paused"
    ) {
      return `${getRoleTerm("trainee")} left — timer running`;
    }
    if (presence.partnerReconnecting) return "Partner reconnecting…";
    if (lessonTimer.pauseReason === "network_outage" && lessonTimer.status === "paused") {
      return "Paused — connection outage";
    }
    if (departureWaitingAfterDecline && isTrainer && departureRejoinSecondsLeft != null) {
      return `Partner stayed — rejoin in ${formatCountdown(departureRejoinSecondsLeft)}`;
    }
    if (!networkOnline && lessonTimer.status === "running") {
      return "Weak connection — lesson continues";
    }
    return null;
  })();

  const showExtensionWaitingCoach =
    !isTrainer &&
    extensionPhase === "awaiting_trainer" &&
    presence.trainerConnected === false;

  let activeModal: LiveLessonModalKind = null;
  let rejoinBlockedReason: string | null = null;

  if (socketReconnectFailed) {
    activeModal = null;
  } else if (departurePrompt) {
    activeModal = "departure_prompt";
  } else if (
    !suppressRejoinBlockedModal &&
    joinCode === "departure_rejoin_blocked" &&
    joinBlockReason
  ) {
    activeModal = "rejoin_blocked";
    rejoinBlockedReason = joinBlockReason;
  } else if (showExtensionWaitingCoach) {
    activeModal = "extension_waiting_coach";
  }

  const remoteVideoConnecting =
    input.partnerInSession &&
    !input.hasRemoteStream &&
    !input.remoteCameraOff &&
    !input.partnerDisconnected &&
    !input.partnerReconnecting &&
    !input.cameraRevoked;

  return {
    statusBanner,
    remoteVideoConnecting,
    timerHint,
    activeModal,
    rejoinBlockedReason,
    showExtensionWaitingCoach,
    departureRejoinCountdown: departureRejoinSecondsLeft,
  };
}
