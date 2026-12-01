/**
 * Map raw LiveKit / WebRTC / socket engine errors to copy safe for the lesson UI.
 * Keep technical detail in logs/Sentry — never surface SDK strings to people in-call.
 */

export type LiveLessonUserError = {
  message: string;
  canRetry: boolean;
};

const DEFAULT: LiveLessonUserError = {
  message: "Something went wrong with the live lesson. Please try again.",
  canRetry: true,
};

const MEDIA_PERMISSION: LiveLessonUserError = {
  message:
    "Camera or microphone access is blocked. Allow access in Settings, then try again.",
  canRetry: true,
};

const SIGNAL: LiveLessonUserError = {
  message:
    "We couldn't connect to the lesson video. Check your connection and try again.",
  canRetry: true,
};

const MEDIA_START: LiveLessonUserError = {
  message: "We couldn't start your camera or microphone. Please try again.",
  canRetry: true,
};

const OTHER_DEVICE: LiveLessonUserError = {
  message: "This lesson is already active on another device.",
  canRetry: false,
};

const CONTINUED_ELSEWHERE: LiveLessonUserError = {
  message: "This lesson was continued on another device.",
  canRetry: false,
};

/** True when the string is already short, human copy (no SDK / host / stack noise). */
function looksUserFacing(raw: string): boolean {
  if (raw.length > 140) return false;
  if (/livekit|websocket|webrtc|peerconnection|sdp|ice |rtc|twirp|wss?:\/\//i.test(raw)) {
    return false;
  }
  if (/timed out|ConnectionError|TypeError|ReferenceError|stack|at \w+\s*\(/i.test(raw)) {
    return false;
  }
  if (/[A-Z][a-zA-Z]+Error:/.test(raw)) return false;
  return true;
}

export function toLiveLessonUserError(
  raw: string | null | undefined
): LiveLessonUserError {
  const msg = String(raw ?? "").trim();
  if (!msg) return DEFAULT;

  const m = msg.toLowerCase();

  if (
    m.includes("permission") ||
    m.includes("notallowed") ||
    (m.includes("camera") && m.includes("denied")) ||
    (m.includes("microphone") && m.includes("denied")) ||
    m.includes("getusermedia")
  ) {
    return MEDIA_PERMISSION;
  }

  if (
    m.includes("signal connection") ||
    m.includes("room connection has timed out") ||
    m.includes("could not establish") ||
    m.includes("could not reach media server") ||
    m.includes("websocket") ||
    m.includes("network request failed") ||
    m.includes("failed to fetch") ||
    (m.includes("livekit") &&
      (m.includes("timed out") ||
        m.includes("unavailable") ||
        m.includes("connect") ||
        m.includes("media server")))
  ) {
    return SIGNAL;
  }

  if (
    m.includes("not in this app build") ||
    m.includes("does not fall back") ||
    m.includes("livekit is unavailable")
  ) {
    return SIGNAL;
  }

  if (
    m.includes("camera") ||
    m.includes("microphone") ||
    m.includes("media devices") ||
    m.includes("could not start camera")
  ) {
    return MEDIA_START;
  }

  if (
    m.includes("already active on another device") ||
    m.includes("join denied") ||
    m.includes("can take over")
  ) {
    return { ...OTHER_DEVICE, message: looksUserFacing(msg) ? msg : OTHER_DEVICE.message };
  }

  if (m.includes("continued on another device") || m.includes("slot taken")) {
    return {
      ...CONTINUED_ELSEWHERE,
      message: looksUserFacing(msg) ? msg : CONTINUED_ELSEWHERE.message,
    };
  }

  if (looksUserFacing(msg)) {
    return { message: msg, canRetry: true };
  }

  return DEFAULT;
}

export function liveLessonErrorCanRetry(raw: string | null | undefined): boolean {
  return toLiveLessonUserError(raw).canRetry;
}
