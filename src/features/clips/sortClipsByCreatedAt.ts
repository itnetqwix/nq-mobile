/** Newest uploads first (locker / library lists). */
export function clipCreatedAtMs(clip: Record<string, unknown>): number {
  const raw = clip.createdAt ?? clip.created_at;
  if (raw == null) return 0;
  const t = new Date(String(raw)).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function sortClipsByCreatedAtDesc<T extends Record<string, unknown>>(clips: T[]): T[] {
  return [...clips].sort((a, b) => clipCreatedAtMs(b) - clipCreatedAtMs(a));
}
