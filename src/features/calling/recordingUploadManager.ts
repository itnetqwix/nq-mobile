/**
 * App-wide owner of lesson-take uploads. Lives outside React so an upload keeps
 * going after the meeting screen unmounts; UI reads progress from
 * `useRecordingUploadStore`.
 */
import { useRecordingUploadStore } from "../../stores/recordingUploadStore";
import {
  listPendingTakes,
  removePendingTake,
  runExclusive,
  savePendingTake,
  type PendingRecordingTake,
} from "./pendingRecordingQueue";
import {
  deleteLocalRecording,
  requestSessionRecordingUpload,
  resumePendingRecordingUploads,
  uploadRecordingTake,
  type SessionRecordingFormat,
} from "./sessionRecordingApi";

const DONE_VISIBLE_MS = 3000;

const uploadedListeners = new Set<(take: PendingRecordingTake) => void>();
const takeCreatedListeners = new Set<(sessionId: string) => void>();

export function onRecordingUploaded(
  cb: (take: PendingRecordingTake) => void
): () => void {
  uploadedListeners.add(cb);
  return () => {
    uploadedListeners.delete(cb);
  };
}

export function onRecordingTakeCreated(cb: (sessionId: string) => void): () => void {
  takeCreatedListeners.add(cb);
  return () => {
    takeCreatedListeners.delete(cb);
  };
}

function notifyTakeCreated(sessionId: string): void {
  takeCreatedListeners.forEach((cb) => cb(sessionId));
}

/** Open an `uploading` take as soon as the lesson ends so the locker can show Processing. */
export async function reserveRecordingTake(opts: {
  sessions: string;
  trainee: string;
  format?: SessionRecordingFormat;
}): Promise<string | null> {
  try {
    const init = await requestSessionRecordingUpload({
      sessions: opts.sessions,
      trainee: opts.trainee,
      format: opts.format ?? "mp4",
      multipart: true,
    });
    if (init.takeId) notifyTakeCreated(opts.sessions);
    return init.takeId;
  } catch {
    return null;
  }
}

/** Upload one take while mirroring its progress into the store. Throws on failure. */
async function trackedUpload(take: PendingRecordingTake): Promise<void> {
  const store = useRecordingUploadStore.getState();
  store.upsert({
    localUri: take.localUri,
    sessionId: take.sessions,
    format: take.format,
    status: "uploading",
    progress: 0,
  });
  try {
    await uploadRecordingTake(take, {
      onProgress: (progress) =>
        useRecordingUploadStore.getState().patch(take.localUri, { progress }),
      onTakeCreated: () => notifyTakeCreated(take.sessions),
    });
  } catch (e) {
    useRecordingUploadStore.getState().patch(take.localUri, {
      status: "failed",
      error: e instanceof Error ? e.message : "Upload failed.",
    });
    throw e;
  }
  useRecordingUploadStore
    .getState()
    .patch(take.localUri, { status: "done", progress: 1, error: undefined });
  setTimeout(() => {
    const cur = useRecordingUploadStore.getState().uploads[take.localUri];
    if (cur?.status === "done") useRecordingUploadStore.getState().remove(take.localUri);
  }, DONE_VISIBLE_MS);
  uploadedListeners.forEach((cb) => cb(take));
}

/**
 * Persist the take (survives kill / background) and upload it. Resolves true
 * once uploaded, false if another run already owns this take. Rejects on failure;
 * the take stays queued for `retryRecordingUpload` / the next foreground resume.
 */
export async function enqueueRecordingUpload(
  take: PendingRecordingTake
): Promise<boolean> {
  await savePendingTake(take).catch(() => undefined);
  const ran = await runExclusive(take.localUri, async () => {
    await trackedUpload(take);
    return true;
  });
  if (!ran) return false;
  await removePendingTake(take.localUri).catch(() => undefined);
  void deleteLocalRecording(take.localUri).catch(() => undefined);
  return true;
}

export async function retryRecordingUpload(localUri: string): Promise<boolean> {
  const take = (await listPendingTakes()).find((t) => t.localUri === localUri);
  if (!take) {
    useRecordingUploadStore.getState().remove(localUri);
    return false;
  }
  return enqueueRecordingUpload(take);
}

export function dismissRecordingUpload(localUri: string): void {
  useRecordingUploadStore.getState().remove(localUri);
}

export function resumeAllRecordingUploads() {
  return resumePendingRecordingUploads(trackedUpload);
}
