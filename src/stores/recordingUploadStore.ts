import { create } from "zustand";

export type RecordingUploadStatus = "uploading" | "done" | "failed";

export type RecordingUploadEntry = {
  localUri: string;
  sessionId: string;
  format: "webm" | "m4a" | "mp4";
  status: RecordingUploadStatus;
  /** 0..1 */
  progress: number;
  error?: string;
};

type RecordingUploadState = {
  uploads: Record<string, RecordingUploadEntry>;
  /** Pill hosts mounted inside the meeting (iOS fullScreenModal hides the root one). */
  meetingHosts: number;
  upsert: (entry: RecordingUploadEntry) => void;
  patch: (localUri: string, patch: Partial<RecordingUploadEntry>) => void;
  remove: (localUri: string) => void;
  addMeetingHost: () => void;
  removeMeetingHost: () => void;
};

/** Lesson-take uploads that outlive the meeting screen (global pill + handoff). */
export const useRecordingUploadStore = create<RecordingUploadState>((set) => ({
  uploads: {},
  meetingHosts: 0,
  addMeetingHost: () => set((s) => ({ meetingHosts: s.meetingHosts + 1 })),
  removeMeetingHost: () =>
    set((s) => ({ meetingHosts: Math.max(0, s.meetingHosts - 1) })),
  upsert: (entry) =>
    set((s) => ({ uploads: { ...s.uploads, [entry.localUri]: entry } })),
  patch: (localUri, patch) =>
    set((s) => {
      const cur = s.uploads[localUri];
      if (!cur) return s;
      return { uploads: { ...s.uploads, [localUri]: { ...cur, ...patch } } };
    }),
  remove: (localUri) =>
    set((s) => {
      if (!s.uploads[localUri]) return s;
      const next = { ...s.uploads };
      delete next[localUri];
      return { uploads: next };
    }),
}));

/** Averaged progress of in-flight uploads, 0..100. */
export function uploadPercent(entries: RecordingUploadEntry[]): number {
  const active = entries.filter((u) => u.status === "uploading");
  if (active.length === 0) return 0;
  const sum = active.reduce((acc, u) => acc + u.progress, 0);
  return Math.round((sum / active.length) * 100);
}

export function selectSessionUploads(
  uploads: Record<string, RecordingUploadEntry>,
  sessionId: string | null | undefined
): RecordingUploadEntry[] {
  if (!sessionId) return [];
  return Object.values(uploads).filter((u) => u.sessionId === sessionId);
}
