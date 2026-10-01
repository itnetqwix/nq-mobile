/**
 * Durable queue of finished lesson takes awaiting upload. Survives screen
 * unmount, app backgrounding and relaunch so a take is never lost to a
 * suspended upload.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export const PENDING_RECORDINGS_KEY = "nq.recording.pendingUploads";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type PendingRecordingTake = {
  /** Local file URI — unique per take, doubles as the id. */
  localUri: string;
  sessions: string;
  trainee: string;
  format: "webm" | "m4a" | "mp4";
  meta?: Record<string, unknown>;
  createdAt: number;
  /** Server take of the last unfinished attempt; retries replace it. */
  takeId?: string;
};

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem">;

async function read(storage: Storage): Promise<PendingRecordingTake[]> {
  try {
    const raw = await storage.getItem(PENDING_RECORDINGS_KEY);
    const list = raw ? (JSON.parse(raw) as PendingRecordingTake[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function listPendingTakes(
  storage: Storage = AsyncStorage
): Promise<PendingRecordingTake[]> {
  return read(storage);
}

export async function savePendingTake(
  take: PendingRecordingTake,
  storage: Storage = AsyncStorage
): Promise<void> {
  const list = (await read(storage)).filter((t) => t.localUri !== take.localUri);
  list.push(take);
  await storage.setItem(PENDING_RECORDINGS_KEY, JSON.stringify(list));
}

/** Patch a queued take; no-op once it has left the queue (never re-adds). */
export async function updatePendingTake(
  localUri: string,
  patch: Partial<PendingRecordingTake>,
  storage: Storage = AsyncStorage
): Promise<void> {
  const list = await read(storage);
  const idx = list.findIndex((t) => t.localUri === localUri);
  if (idx < 0) return;
  list[idx] = { ...list[idx], ...patch };
  await storage.setItem(PENDING_RECORDINGS_KEY, JSON.stringify(list));
}

export async function removePendingTake(
  localUri: string,
  storage: Storage = AsyncStorage
): Promise<void> {
  const list = await read(storage);
  const next = list.filter((t) => t.localUri !== localUri);
  if (next.length !== list.length) {
    await storage.setItem(PENDING_RECORDINGS_KEY, JSON.stringify(next));
  }
}

const inFlight = new Set<string>();

/** Run one upload per take at a time across the hook and the resumer. */
export async function runExclusive<T>(
  localUri: string,
  fn: () => Promise<T>
): Promise<T | undefined> {
  if (inFlight.has(localUri)) return undefined;
  inFlight.add(localUri);
  try {
    return await fn();
  } finally {
    inFlight.delete(localUri);
  }
}

/**
 * Retry every queued take. Successful takes and expired / missing files are
 * dropped; failures stay queued for the next foreground.
 */
export async function resumePendingTakes(deps: {
  upload: (take: PendingRecordingTake) => Promise<void>;
  fileExists: (uri: string) => Promise<boolean>;
  deleteFile?: (uri: string) => Promise<void>;
  storage?: Storage;
  now?: number;
}): Promise<{ uploaded: number; failed: number; dropped: number }> {
  const storage = deps.storage ?? AsyncStorage;
  const now = deps.now ?? Date.now();
  const result = { uploaded: 0, failed: 0, dropped: 0 };
  for (const take of await read(storage)) {
    if (now - take.createdAt > MAX_AGE_MS || !(await deps.fileExists(take.localUri))) {
      await removePendingTake(take.localUri, storage);
      result.dropped += 1;
      continue;
    }
    try {
      const ran = await runExclusive(take.localUri, async () => {
        await deps.upload(take);
        return true;
      });
      if (!ran) continue;
      await removePendingTake(take.localUri, storage);
      await deps.deleteFile?.(take.localUri).catch(() => undefined);
      result.uploaded += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
