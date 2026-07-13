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

export function sortClipsByCreatedAtDesc<T>(clips: T[]): T[] {
  return [...clips].sort(
    (a, b) =>
      clipCreatedAtMs(b as { createdAt?: unknown; created_at?: unknown }) -
      clipCreatedAtMs(a as { createdAt?: unknown; created_at?: unknown })
  );
}
