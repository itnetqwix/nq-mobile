/**
 * Device × geo runbook for live lessons (keep in sync with
 * nq-backend-main/src/e2e/liveLesson/deviceGeoMatrix.ts).
 * Not a device farm — print via scripts/run-live-lesson-qa-matrix.ts
 * then verify the session in Admin Live Lessons share pack.
 */
export const DEVICE_GEO_SMOKES = [
  { qa: 15, title: "Join + two-way A/V" },
  { qa: 21, title: "Clip play + locked scrub ~100ms" },
  { qa: 20, title: "Annotate" },
  { qa: 1, title: "Brief network drop" },
  { qa: 4, title: "Leave / Stay" },
] as const;

export const DEVICE_GEO_PRIORITY_CELLS = [
  {
    id: "DG-01",
    trainer: "iPhone app",
    trainee: "Android app",
    geo: "US↔IN",
    why: "decoder / clip + high RTT",
  },
  {
    id: "DG-02",
    trainer: "iPhone app",
    trainee: "Mac Safari",
    geo: "US↔IN",
    why: "clip-playback + high RTT",
  },
  {
    id: "DG-03",
    trainer: "Mac Chrome",
    trainee: "Windows Chrome",
    geo: "same-region",
    why: "desktop autoplay / WebRTC",
  },
  {
    id: "DG-04",
    trainer: "iPhone app",
    trainee: "Windows Chrome",
    geo: "US↔IN",
    why: "mixed native + web + high RTT",
  },
] as const;
