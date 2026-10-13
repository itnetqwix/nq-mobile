/**
 * True on-screen (rotation-applied) size of a clip.
 *
 * `player.videoTrack.size` is the codec size: expo-video ignores the rotation tag on
 * both platforms (iOS `naturalSize`, Android `Format.width/height`), so a portrait
 * phone clip reports 1920x1080. Guessing the orientation from the player frame is
 * device-dependent — in a wide dual pane it keeps the wrong landscape box — which put
 * the annotation overlay on a different rectangle than the painted picture, and made
 * trainer/trainee (and burn-in) disagree. A decoded still is always rotation-correct,
 * so read the orientation from one.
 */

export type DisplaySize = { width: number; height: number };

type Getter = (uri: string) => Promise<DisplaySize | null>;

const MIN_PX = 16;
/** Allowed aspect mismatch between the still and the codec size (or its transpose). */
const ASPECT_TOLERANCE = 0.05;

const resolved = new Map<string, DisplaySize>();
const inflight = new Map<string, Promise<DisplaySize | null>>();

function valid(s: DisplaySize | null | undefined): s is DisplaySize {
  return !!s && s.width > MIN_PX && s.height > MIN_PX && Number.isFinite(s.width + s.height);
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) / b <= ASPECT_TOLERANCE;
}

/**
 * Accept the still's size only if it is the codec size or its transpose — anything
 * else is a bad decode, and the heuristic stays in charge.
 */
export function pickTrueDisplaySize(
  raw: DisplaySize | null | undefined,
  still: DisplaySize | null | undefined
): DisplaySize | null {
  if (!valid(still)) return null;
  if (!valid(raw)) return { width: still.width, height: still.height };
  const rawAspect = raw.width / raw.height;
  const stillAspect = still.width / still.height;
  if (close(stillAspect, rawAspect)) return { width: raw.width, height: raw.height };
  if (close(stillAspect, 1 / rawAspect)) return { width: raw.height, height: raw.width };
  return null;
}

export function getKnownClipDisplaySize(uri: string): DisplaySize | null {
  return resolved.get(uri) ?? null;
}

/** Resolve (once per uri) the rotation-correct aspect via `getStill`. */
export function resolveClipDisplaySize(uri: string, getStill: Getter): Promise<DisplaySize | null> {
  const known = resolved.get(uri);
  if (known) return Promise.resolve(known);
  const pending = inflight.get(uri);
  if (pending) return pending;
  const p = getStill(uri)
    .then((size) => {
      if (valid(size)) {
        resolved.set(uri, size);
        return size;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(uri);
    });
  inflight.set(uri, p);
  return p;
}

export function __resetClipDisplaySizeForTests() {
  resolved.clear();
  inflight.clear();
}
