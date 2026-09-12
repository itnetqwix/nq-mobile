/**
 * Plan-tier capture quality (mirrors nq-backend-main recordingQuality).
 * Plus → 360p; Pro → 1080p; Max → 2K (1440p). Never upscale past source.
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

  let width: number;
  let height: number;
  if (preferPortrait) {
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

  if (longEdge < Math.max(width, height)) {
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
