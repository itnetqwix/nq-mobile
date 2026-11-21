/** Newest uploads first (locker / library lists). */
export function clipCreatedAtMs(clip: {
  createdAt?: unknown;
  created_at?: unknown;
}): number {
  const raw = clip.createdAt ?? clip.created_at;
  if (raw == null) return 0;
  const t = new Date(String(raw)).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function clipActivityAtMs(clip: {
  shared_at?: unknown;
  sharedAt?: unknown;
  createdAt?: unknown;
  created_at?: unknown;
}): number {
  const raw =
    clip.shared_at ??
    clip.sharedAt ??
    clip.createdAt ??
    clip.created_at;
  if (raw == null) return 0;
  const t = new Date(String(raw)).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function sortClipsByCreatedAtDesc<T>(clips: T[]): T[] {
  return [...clips].sort(
    (a, b) =>
      clipCreatedAtMs(b as { createdAt?: unknown; created_at?: unknown }) -
      clipCreatedAtMs(a as { createdAt?: unknown; created_at?: unknown })
  );
}

export function formatClipCreatedAt(clip: {
  createdAt?: unknown;
  created_at?: unknown;
}): string | null {
  const ms = clipCreatedAtMs(clip);
  if (!ms) return null;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function sortClipsByActivityDesc<T>(clips: T[]): T[] {
  return [...clips].sort(
    (a, b) =>
      clipActivityAtMs(
        b as {
          shared_at?: unknown;
          sharedAt?: unknown;
          createdAt?: unknown;
          created_at?: unknown;
        }
      ) -
      clipActivityAtMs(
        a as {
          shared_at?: unknown;
          sharedAt?: unknown;
          createdAt?: unknown;
          created_at?: unknown;
        }
      )
  );
}
