/** Pinch / double-tap zoom ceiling for the video picture. */
export const MAX_VIDEO_ZOOM = 4;

/**
 * Zoom that makes a `contain`-fitted video cover its box (e.g. a 16:9 lesson
 * recording on a portrait phone).
 */
export function fillZoomFor(boxW: number, boxH: number, videoW: number, videoH: number): number {
  if (!(boxW > 0 && boxH > 0 && videoW > 0 && videoH > 0)) return 2;
  const contain = Math.min(boxW / videoW, boxH / videoH);
  const cover = Math.max(boxW / videoW, boxH / videoH);
  const z = cover / contain;
  // Nearly the same shape as the screen: a fixed 2x is more useful than a 1.05x nudge.
  return Math.min(MAX_VIDEO_ZOOM, z < 1.2 ? 2 : z);
}

/** Where the centre content sits in a lesson recording over time (from the recorder). */
export type FramingSegment = { t: number; x: number; y: number; w: number; h: number };
export type RecordingFraming = {
  frame: { w: number; h: number };
  segments: FramingSegment[];
};

/** API payload → framing, or null when there is nothing usable. */
export function parseRecordingFraming(raw: unknown): RecordingFraming | null {
  const f = raw as RecordingFraming | null | undefined;
  if (!(Number(f?.frame?.w) > 0 && Number(f?.frame?.h) > 0)) return null;
  if (!Array.isArray(f?.segments)) return null;
  const segments = f.segments.filter(
    (s) => [s?.t, s?.x, s?.y, s?.w, s?.h].every(Number.isFinite) && s.w > 0 && s.h > 0
  );
  return segments.length ? { frame: f.frame, segments } : null;
}

/** Auto-framing only helps a phone held upright; tablets and landscape show the whole frame. */
export function isPortraitPhone(viewW: number, viewH: number): boolean {
  return viewW > 0 && viewW < 600 && viewH > viewW;
}

/** The segment playing at `ms` (segments are sorted by `t`). */
export function segmentAt(segments: FramingSegment[], ms: number): FramingSegment | null {
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    if (segments[i]!.t <= ms) return segments[i]!;
  }
  return segments[0] ?? null;
}

/** Zoom + offset that shows a segment as large as possible, whole, in a `contain` player. */
export function frameTransform(
  segment: FramingSegment,
  frame: { w: number; h: number },
  viewW: number,
  viewH: number
): { zoom: number; x: number; y: number } {
  const contentW = Math.min(viewW, (viewH * frame.w) / frame.h);
  const contentH = Math.min(viewH, (viewW * frame.h) / frame.w);
  const fit = Math.min(viewW / (segment.w * contentW), viewH / (segment.h * contentH));
  const zoom = Math.min(MAX_VIDEO_ZOOM, Math.max(1, fit));
  // Centre the segment, but never pull the picture's edge into view.
  const offset = (centre: number, content: number, view: number) => {
    const max = Math.max(0, (content * zoom - view) / 2);
    return Math.min(max, Math.max(-max, (0.5 - centre) * content * zoom)) || 0;
  };
  return {
    zoom,
    x: offset(segment.x + segment.w / 2, contentW, viewW),
    y: offset(segment.y + segment.h / 2, contentH, viewH),
  };
}
