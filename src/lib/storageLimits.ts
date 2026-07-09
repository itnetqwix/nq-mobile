/** Matches backend `MAX_CLIP_FILE_BYTES` (50 MB). */
export const MAX_CLIP_FILE_BYTES = 50 * 1024 * 1024;

export function formatStorageMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function formatStorageGb(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 10) return `${gb.toFixed(1)} GB`;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}
