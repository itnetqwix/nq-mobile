/**
 * Plan-tier capture quality (mirrors nq-backend-main recordingQuality).
 * Ladder: 360p / 720p / 1080p / 2K (1440p). No 480p rung.
 * Caps: Plus → 360p; Pro → 1080p; Max → 2K. Free → cannot record.
 * Capture picker may only offer steps ≤ plan max (never upscale).
 */

export type StoragePlanId = "free" | "plus_5gb" | "pro_10gb" | "max_25gb";
export type RecordingDeviceClass = "phone" | "tablet" | "desktop" | "unknown";
export type RecordingOrientation = "portrait" | "landscape";

export type CaptureSize = {
  width: number;
  height: number;
  bitrate: number;
  fps: number;
  longEdge: number;
};

function asPlanId(raw: unknown): StoragePlanId {
  const id = String(raw || "free");
  if (
    id === "free" ||
    id === "plus_5gb" ||
    id === "pro_10gb" ||
    id === "max_25gb"
  ) {
    return id;
  }
  return "free";
}

export function recordingMaxLongEdge(planId: unknown): number {
  const id = asPlanId(planId);
  if (id === "free") return 0;
  if (id === "plus_5gb") return 360;
  if (id === "pro_10gb") return 1080;
  if (id === "max_25gb") return 1440;
  return 0;
}

export function recordingQualityLabelFromLongEdge(
  longEdge: unknown
): string | null {
  const long = Math.max(0, Math.round(Number(longEdge) || 0));
  if (long <= 0) return null;
  if (long <= 360) return "360p";
  if (long <= 720) return "720p";
  if (long <= 1080) return "1080p";
  return "2K";
}

export type RecordingQualityTiers = "360p" | "720p" | "1080p" | "2k";

const QUALITY_LADDER: { tier: RecordingQualityTiers; longEdge: number }[] = [
  { tier: "360p", longEdge: 360 },
  { tier: "720p", longEdge: 720 },
  { tier: "1080p", longEdge: 1080 },
  { tier: "2k", longEdge: 1440 },
];

/**
 * Rendition / capture picker ladder capped at `capLongEdge` (usually the
 * actor's plan max), and never exceeding `sourceLongEdge` when known.
 */
export function recordingQualityLadder(
  capLongEdge: number,
  sourceLongEdge = 0
): { tier: RecordingQualityTiers; longEdge: number }[] {
  const cap = Math.max(0, Math.round(Number(capLongEdge) || 0));
  if (cap <= 0) return [];
  const srcCap = sourceLongEdge > 0 ? Math.min(cap, sourceLongEdge) : cap;
  const steps = QUALITY_LADDER.filter((s) => s.longEdge <= srcCap);
  return steps.length > 0 ? steps : [QUALITY_LADDER[0]!];
}

/** Tier labels the capture UI may offer for a plan/source cap. */
export function allowedCaptureTiers(
  capLongEdge: number,
  sourceLongEdge = 0
): RecordingQualityTiers[] {
  return recordingQualityLadder(capLongEdge, sourceLongEdge).map((s) => s.tier);
}

export function longEdgeForTier(tier: RecordingQualityTiers): number {
  return QUALITY_LADDER.find((s) => s.tier === tier)?.longEdge ?? 0;
}

export function recordingQualityLabel(planId: unknown): string | null {
  return recordingQualityLabelFromLongEdge(recordingMaxLongEdge(planId));
}

export function recordingTargetBitrate(planId: unknown): number {
  const id = asPlanId(planId);
  if (id === "free") return 0;
  if (id === "plus_5gb") return 1_000_000;
  if (id === "pro_10gb") return 4_000_000;
  if (id === "max_25gb") return 8_000_000;
  return 0;
}

export function recordingTargetFps(planId: unknown): number {
  const id = asPlanId(planId);
  if (id === "free") return 0;
  if (id === "plus_5gb") return 15;
  if (id === "pro_10gb") return 24;
  if (id === "max_25gb") return 30;
  return 0;
}

function even(n: number): number {
  const x = Math.max(2, Math.round(n));
  return x % 2 === 0 ? x : x - 1;
}

function sizeForSourceAspect(
  longEdge: number,
  sourceW: number,
  sourceH: number
): { width: number; height: number } | null {
  if (sourceW <= 0 || sourceH <= 0) return null;
  if (sourceH >= sourceW) {
    return {
      width: even((longEdge * sourceW) / sourceH),
      height: even(longEdge),
    };
  }
  return {
    width: even(longEdge),
    height: even((longEdge * sourceH) / sourceW),
  };
}

/**
 * Capping a tall portrait phone by its long edge leaves the recording only ~650px wide on Max
 * (1080x2400 -> 648x1440), which looks soft. Pro/Max size portrait captures by width instead.
 */
function portraitWidthTarget(longEdge: number): number {
  if (longEdge >= 1440) return 1080;
  if (longEdge >= 1080) return 720;
  return 0;
}

export function resolveCaptureSize(opts: {
  planId: unknown;
  deviceClass?: RecordingDeviceClass;
  orientation?: RecordingOrientation;
  sourceW?: number;
  sourceH?: number;
  /** Server entitlement long-edge override (from join-readiness). */
  maxLongEdge?: number;
}): CaptureSize {
  const entitlementLong = Math.max(0, Math.round(Number(opts.maxLongEdge) || 0));
  const planLong =
    entitlementLong > 0
      ? entitlementLong
      : recordingMaxLongEdge(opts.planId);
  const bitrate = recordingTargetBitrate(opts.planId);
  const fps = recordingTargetFps(opts.planId);
  if (planLong <= 0) {
    return { width: 0, height: 0, bitrate: 0, fps: 0, longEdge: 0 };
  }

  const srcW = Math.max(0, Number(opts.sourceW) || 0);
  const srcH = Math.max(0, Number(opts.sourceH) || 0);
  const sourceLong = Math.max(srcW, srcH) || planLong;
  const longEdge = Math.min(planLong, sourceLong);

  const orientation: RecordingOrientation =
    opts.orientation || (srcH > srcW ? "portrait" : "landscape");

  const preferPortrait =
    orientation === "portrait" ||
    (orientation !== "landscape" && opts.deviceClass === "phone");

  const widthTarget =
    srcH > srcW && preferPortrait ? Math.min(srcW, portraitWidthTarget(longEdge)) : 0;
  const sourceAspectSize =
    widthTarget > 0
      ? { width: even(widthTarget), height: even((widthTarget * srcH) / srcW) }
      : sizeForSourceAspect(longEdge, srcW, srcH);
  let width: number;
  let height: number;
  if (sourceAspectSize) {
    // Screen recordings must keep the actual device/stage aspect. Forcing a
    // tall phone display into 9:16 visibly squashes the captured lesson.
    ({ width, height } = sourceAspectSize);
  } else if (preferPortrait) {
    height = even(longEdge);
    width = even((height * 9) / 16);
  } else if (longEdge <= 360) {
    width = even(640);
    height = even(360);
  } else if (longEdge <= 720) {
    width = even(1280);
    height = even(720);
  } else if (longEdge <= 1080) {
    width = even(1920);
    height = even(1080);
  } else {
    width = even(2560);
    height = even(1440);
  }

  if (widthTarget <= 0 && longEdge < Math.max(width, height)) {
    if (preferPortrait) {
      height = even(longEdge);
      width = even((height * 9) / 16);
    } else {
      width = even(longEdge);
      height = even((width * 9) / 16);
    }
  }

  if (srcW > 0 && srcH > 0) {
    const scale = Math.min(1, srcW / width, srcH / height);
    width = even(width * scale);
    height = even(height * scale);
  }

  return {
    width,
    height,
    bitrate,
    fps,
    longEdge: Math.max(width, height),
  };
}
