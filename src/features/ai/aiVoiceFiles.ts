/**
 * On-device storage for the assistant's voice clips.
 *
 * Clips live in the app's document directory (one folder per user) and history only keeps a
 * reference. They are never uploaded for storage; the server transcribes them in memory.
 */
import * as FileSystem from "expo-file-system/legacy";

function userDir(userId: string | null | undefined): string | null {
  if (!FileSystem.documentDirectory) return null;
  const safe = (userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_") || "anon";
  return `${FileSystem.documentDirectory}ai-voice/${safe}/`;
}

/** Copy a fresh recording out of the cache so it survives OS cleanup. Falls back to the original uri. */
export async function persistVoiceClip(userId: string | null | undefined, tmpUri: string): Promise<string> {
  const dir = userDir(userId);
  if (!dir) return tmpUri;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const dest = `${dir}clip-${Date.now()}.m4a`;
    await FileSystem.copyAsync({ from: tmpUri, to: dest });
    await FileSystem.deleteAsync(tmpUri, { idempotent: true }).catch(() => undefined);
    return dest;
  } catch {
    return tmpUri;
  }
}

export async function voiceClipExists(uri: string | undefined | null): Promise<boolean> {
  if (!uri) return false;
  try {
    return (await FileSystem.getInfoAsync(uri)).exists;
  } catch {
    return false;
  }
}

/** A clip this young may not be in the saved history yet (write races), so orphan sweeps skip it. */
const FRESH_CLIP_GRACE_MS = 5 * 60 * 1000;

function clipTimestamp(name: string): number {
  const m = /^clip-(\d+)\./.exec(name);
  return m ? Number(m[1]) : 0;
}

/** Delete every clip a user has (no `keepUris`), or only the old ones not in `keepUris`. */
export async function reapVoiceClips(
  userId: string | null | undefined,
  keepUris?: ReadonlySet<string>
): Promise<void> {
  const dir = userDir(userId);
  if (!dir) return;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) return;
    const names = await FileSystem.readDirectoryAsync(dir);
    await Promise.all(
      names
        .filter((n) => {
          if (!keepUris) return true;
          if (keepUris.has(`${dir}${n}`)) return false;
          return Date.now() - clipTimestamp(n) > FRESH_CLIP_GRACE_MS;
        })
        .map((n) => FileSystem.deleteAsync(`${dir}${n}`, { idempotent: true }).catch(() => undefined))
    );
  } catch {
    /** Best-effort housekeeping. */
  }
}
