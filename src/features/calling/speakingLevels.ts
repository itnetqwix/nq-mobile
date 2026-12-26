/**
 * Meet/Zoom-style speaking levels from MediaStream audio tracks.
 * Uses Web Audio AnalyserNode when available; otherwise levels stay 0
 * (LiveKit engines push levels via onSpeakingLevels).
 */

export type SpeakingLevels = { local: number; remote: number };

const SPEAK_THRESHOLD = 0.08;
const DECAY = 0.82;

type AnalyserHandle = {
  ctx: { close?: () => Promise<void> | void; state?: string; resume?: () => Promise<void> };
  analyser: {
    fftSize: number;
    frequencyBinCount: number;
    getByteTimeDomainData: (arr: Uint8Array<ArrayBuffer>) => void;
  };
  data: Uint8Array<ArrayBuffer>;
  source: { disconnect: () => void };
};

function levelFromAnalyser(a: AnalyserHandle): number {
  a.analyser.getByteTimeDomainData(a.data);
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) {
    const v = (a.data[i]! - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / a.data.length) * 3.2);
}

function makeAnalyser(stream: MediaStream): AnalyserHandle | null {
  const AC =
    (globalThis as { AudioContext?: new () => AudioContext }).AudioContext ??
    (globalThis as { webkitAudioContext?: new () => AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const audioTracks = stream.getAudioTracks?.() ?? [];
  if (audioTracks.length === 0) return null;
  try {
    const ctx = new AC();
    void ctx.resume?.();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);
    return {
      ctx,
      analyser,
      data: new Uint8Array(analyser.frequencyBinCount),
      source,
    };
  } catch {
    return null;
  }
}

function disposeAnalyser(h: AnalyserHandle | null) {
  if (!h) return;
  try {
    h.source.disconnect();
  } catch {
    /* already gone */
  }
  try {
    void h.ctx.close?.();
  } catch {
    /* already gone */
  }
}

/** Smooth + threshold so rings don't flicker on breath noise. */
export function smoothSpeakingLevel(prev: number, next: number): number {
  const raw = next >= SPEAK_THRESHOLD ? next : 0;
  if (raw <= 0) return prev * DECAY < 0.02 ? 0 : prev * DECAY;
  return Math.max(raw, prev * 0.55);
}

export function isActivelySpeaking(level: number): boolean {
  return level >= SPEAK_THRESHOLD;
}

/**
 * Poll local/remote stream levels ~10Hz. Returns a stop fn.
 * `localMuted` forces local level to 0 (mic off).
 */
export function startSpeakingLevelMonitor(opts: {
  getLocalStream: () => MediaStream | null;
  getRemoteStream: () => MediaStream | null;
  isLocalMuted?: () => boolean;
  isRemoteMuted?: () => boolean;
  onLevels: (levels: SpeakingLevels) => void;
}): () => void {
  let localA: AnalyserHandle | null = null;
  let remoteA: AnalyserHandle | null = null;
  let localStreamId: string | null = null;
  let remoteStreamId: string | null = null;
  let localSmooth = 0;
  let remoteSmooth = 0;
  let stopped = false;

  const streamKey = (s: MediaStream | null) => {
    if (!s) return null;
    const id = (s as { id?: string }).id;
    if (id) return String(id);
    const tracks = s.getAudioTracks?.() ?? [];
    return tracks.map((t) => t.id).join(",") || null;
  };

  const tick = () => {
    if (stopped) return;
    const local = opts.getLocalStream();
    const remote = opts.getRemoteStream();
    const lk = streamKey(local);
    const rk = streamKey(remote);
    if (lk !== localStreamId) {
      disposeAnalyser(localA);
      localA = local ? makeAnalyser(local) : null;
      localStreamId = lk;
    }
    if (rk !== remoteStreamId) {
      disposeAnalyser(remoteA);
      remoteA = remote ? makeAnalyser(remote) : null;
      remoteStreamId = rk;
    }
    const localRaw =
      opts.isLocalMuted?.() || !localA ? 0 : levelFromAnalyser(localA);
    const remoteRaw =
      opts.isRemoteMuted?.() || !remoteA ? 0 : levelFromAnalyser(remoteA);
    localSmooth = smoothSpeakingLevel(localSmooth, localRaw);
    remoteSmooth = smoothSpeakingLevel(remoteSmooth, remoteRaw);
    opts.onLevels({ local: localSmooth, remote: remoteSmooth });
  };

  const id = setInterval(tick, 100);
  tick();
  return () => {
    stopped = true;
    clearInterval(id);
    disposeAnalyser(localA);
    disposeAnalyser(remoteA);
    localA = null;
    remoteA = null;
  };
}
