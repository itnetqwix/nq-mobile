import { Platform } from "react-native";

type NetQwixMeetingNative = {
  isPipSupported: () => boolean;
  isScreenCaptured?: () => boolean;
  isNativeLessonRecordAvailable?: () => boolean;
  getMemoryStats?: () => { footprintMb: number; availableMb: number };
  startNativeLessonRecord?: (
    width: number,
    height: number,
    bitrate: number,
    fps: number
  ) => Promise<void>;
  stopNativeLessonRecord?: () => Promise<string>;
  setLessonCaptureSecure?: (enabled: boolean) => void;
  addListener?: (
    event: string,
    listener: (payload: { captured?: boolean }) => void
  ) => { remove: () => void };
  enterPipMode: (width: number, height: number) => Promise<void>;
  exitPipMode: () => Promise<void>;
  composeLessonRecording: (
    framePaths: string[],
    audioPath: string | null,
    frameDurationMs: number,
    bitrate?: number | null,
    frameTimestampsMs?: number[] | null
  ) => Promise<string>;
  lessonRecordingFileHasAudio?: (uri: string) => Promise<boolean>;
};

let native: NetQwixMeetingNative | null = null;

/** Desired FLAG_SECURE while live; in-app shot/record may temporarily clear it. */
let lessonSecureDesired = false;
let insecureHoldCount = 0;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireNativeModule } = require("expo-modules-core") as {
    requireNativeModule: (name: string) => NetQwixMeetingNative;
  };
  native = requireNativeModule("NetQwixMeeting");
} catch {
  native = null;
}

function applySecureFlag(enabled: boolean): void {
  if (Platform.OS !== "android") return;
  try {
    native?.setLessonCaptureSecure?.(enabled);
  } catch {
    /* ignore */
  }
}

function syncSecureFlag(): void {
  applySecureFlag(lessonSecureDesired && insecureHoldCount === 0);
}

/**
 * Banking-style Android block for OS/third-party recorders during live lessons.
 * No-op on iOS (uses UIScreen.isCaptured + UI blackout instead).
 */
export function setLessonCaptureSecureDesired(enabled: boolean): void {
  lessonSecureDesired = enabled;
  syncSecureFlag();
}

/** Temporarily allow pixels for in-app view-shot / Plus+ Record. */
export async function withLessonCaptureInsecure<T>(
  fn: () => Promise<T>
): Promise<T> {
  const flipsSecureOff =
    Platform.OS === "android" && lessonSecureDesired && insecureHoldCount === 0;
  insecureHoldCount += 1;
  syncSecureFlag();
  // Let SurfaceFlinger drop the secure surface before PixelCopy/view-shot.
  if (flipsSecureOff) await new Promise((r) => setTimeout(r, 48));
  try {
    return await fn();
  } finally {
    insecureHoldCount = Math.max(0, insecureHoldCount - 1);
    syncSecureFlag();
  }
}

/** Hold insecure for Plus+ recording duration (pair with releaseLessonCaptureInsecureHold). */
export function acquireLessonCaptureInsecureHold(): void {
  insecureHoldCount += 1;
  syncSecureFlag();
}

export function releaseLessonCaptureInsecureHold(): void {
  insecureHoldCount = Math.max(0, insecureHoldCount - 1);
  syncSecureFlag();
}

export function isScreenCaptured(): boolean {
  try {
    return native?.isScreenCaptured?.() ?? false;
  } catch {
    return false;
  }
}

export function subscribeScreenCaptureChanged(
  listener: (captured: boolean) => void
): () => void {
  if (!native?.addListener) return () => undefined;
  const sub = native.addListener("onScreenCaptureChanged", (payload) => {
    listener(!!payload?.captured);
  });
  return () => sub.remove();
}

/** Android uses native PiP; iOS uses react-native-webrtc `iosPIP` on MeetingIosPipHost. */
export function isMeetingPipSupported(): boolean {
  if (Platform.OS === "ios") {
    if (typeof Platform.Version === "string") {
      const major = parseInt(String(Platform.Version).split(".")[0], 10);
      return major >= 15;
    }
    return Number(Platform.Version) >= 15;
  }
  if (native?.isPipSupported) {
    try {
      return native.isPipSupported();
    } catch {
      return false;
    }
  }
  return Platform.OS === "android";
}

export async function enterMeetingPipMode(
  aspectWidth = 9,
  aspectHeight = 16
): Promise<boolean> {
  if (Platform.OS === "ios") {
    return isMeetingPipSupported();
  }
  if (!native?.enterPipMode) return false;
  try {
    await native.enterPipMode(aspectWidth, aspectHeight);
    return true;
  } catch {
    return false;
  }
}

export async function exitMeetingPipMode(): Promise<void> {
  if (Platform.OS === "ios") return;
  try {
    await native?.exitPipMode?.();
  } catch {
    /* ignore */
  }
}

export type ComposeLessonRecordingOptions = {
  frameUris: string[];
  audioUri?: string | null;
  frameDurationMs?: number;
  /**
   * Actual capture time (ms, normalized to 0) of each frame in `frameUris`,
   * same length/order as `frameUris`. When present, native places each frame
   * at its real timestamp instead of a flat average.
   */
  frameTimestampsMs?: number[];
  /** Plan target bitrate (bps). Native falls back to encoder default when omitted. */
  bitrate?: number | null;
};

/**
 * Muxes stage snapshots + optional lesson audio into one MP4 (H.264 + AAC when audio present).
 */
export async function composeLessonRecording(
  options: ComposeLessonRecordingOptions
): Promise<string | null> {
  const {
    frameUris,
    audioUri = null,
    frameDurationMs = 100,
    frameTimestampsMs,
    bitrate = null,
  } = options;
  if (!native?.composeLessonRecording || frameUris.length < 2) {
    return null;
  }
  try {
    const uri = await native.composeLessonRecording(
      frameUris,
      audioUri,
      frameDurationMs,
      bitrate && bitrate > 0 ? bitrate : null,
      frameTimestampsMs && frameTimestampsMs.length === frameUris.length
        ? frameTimestampsMs
        : null
    );
    return uri || null;
  } catch (e) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[composeLessonRecording] failed", e);
    }
    return null;
  }
}

/** Whole-process memory (iOS): footprint and headroom before the OS refuses allocations. */
export function readNativeMemoryStats(): { footprintMb: number; availableMb: number } | null {
  try {
    const s = native?.getMemoryStats?.();
    if (!s) return null;
    const footprintMb = Number(s.footprintMb);
    const availableMb = Number(s.availableMb);
    if (!Number.isFinite(footprintMb) || !Number.isFinite(availableMb)) return null;
    return { footprintMb, availableMb };
  } catch {
    return null;
  }
}

/** True when ReplayKit (iOS) / MediaProjection (Android) in-app record is ready. */
export function isNativeLessonRecordAvailable(): boolean {
  try {
    return !!native?.isNativeLessonRecordAvailable?.();
  } catch {
    return false;
  }
}

export type NativeLessonRecordOptions = {
  width: number;
  height: number;
  bitrate: number;
  fps: number;
};

export type NativeLessonRecordStart = "ok" | "declined" | "failed";

export type NativeRecordFailure = { stage: "start" | "stop"; code?: string; message: string };

let lastNativeRecordFailure: NativeRecordFailure | null = null;

/** Why the last native start/stop failed (those calls swallow errors and return "failed"/null). */
export function takeLastNativeRecordFailure(): NativeRecordFailure | null {
  const f = lastNativeRecordFailure;
  lastNativeRecordFailure = null;
  return f;
}

function noteNativeFailure(stage: "start" | "stop", e: unknown): void {
  const err = e as { code?: string; message?: string } | null;
  lastNativeRecordFailure = {
    stage,
    code: err?.code,
    message: err?.message ?? String(e),
  };
}

/**
 * Start OS-backed in-app screen record for Plus+ lessons.
 * Pair with stopNativeLessonRecord. "declined" = user refused the OS prompt
 * (don't fall back to another recorder); "failed" = caller may fall back.
 */
export async function startNativeLessonRecord(
  opts: NativeLessonRecordOptions
): Promise<NativeLessonRecordStart> {
  if (!native?.startNativeLessonRecord || !isNativeLessonRecordAvailable()) {
    return "failed";
  }
  try {
    await native.startNativeLessonRecord(
      Math.max(2, Math.round(opts.width)),
      Math.max(2, Math.round(opts.height)),
      Math.max(0, Math.round(opts.bitrate)),
      Math.max(1, Math.round(opts.fps))
    );
    return "ok";
  } catch (e) {
    const err = e as { code?: string; message?: string } | null;
    if (err?.code === "E_CONSENT" || err?.message?.includes("E_CONSENT")) {
      return "declined";
    }
    noteNativeFailure("start", e);
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[startNativeLessonRecord] failed", e);
    }
    return "failed";
  }
}

export async function lessonRecordingFileHasAudio(uri: string): Promise<boolean> {
  if (!native?.lessonRecordingFileHasAudio) return true;
  try {
    return !!(await native.lessonRecordingFileHasAudio(uri));
  } catch {
    return false;
  }
}

export async function stopNativeLessonRecord(): Promise<string | null> {
  if (!native?.stopNativeLessonRecord) return null;
  try {
    const uri = await native.stopNativeLessonRecord();
    return uri || null;
  } catch (e) {
    noteNativeFailure("stop", e);
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[stopNativeLessonRecord] failed", e);
    }
    return null;
  }
}
