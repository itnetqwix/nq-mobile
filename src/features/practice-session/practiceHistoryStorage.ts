/**
 * Local practice-session history — separate from lesson Game Plans locker.
 * Device-only (no backend practice API yet).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

import { assertLocalFileIsPdf } from "../../lib/pdfFileUtils";

export type PracticeHistoryClip = {
  id: string;
  title: string;
};

export type PracticeHistoryShot = {
  uri: string;
  title: string;
  description: string;
};

export type PracticeHistoryRecord = {
  id: string;
  createdAt: string;
  durationMin: 15 | 30;
  /** Wall-clock start of the practice run (ISO). */
  sessionStartedAt: string | null;
  planTitle: string;
  planNotes: string;
  clips: PracticeHistoryClip[];
  shots: PracticeHistoryShot[];
  /** Sandboxed PDF URI when exported. */
  pdfUri: string | null;
};

const PREFIX = "nq.practiceHistory.";
const DIR = `${FileSystem.documentDirectory ?? ""}practice-sessions/`;

function keyFor(userId: string | null | undefined): string {
  return userId ? `${PREFIX}user.${userId}` : `${PREFIX}guest`;
}

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

function ensureFileUri(uri: string): string {
  const raw = String(uri ?? "").trim();
  if (!raw) return raw;
  if (
    raw.startsWith("file://") ||
    raw.startsWith("content://") ||
    raw.startsWith("http://") ||
    raw.startsWith("https://")
  ) {
    return raw;
  }
  return `file://${raw}`;
}

async function copyIntoSandbox(src: string, destName: string): Promise<string> {
  await ensureDir();
  const dest = ensureFileUri(`${DIR}${destName}`);
  const from = ensureFileUri(src);
  if (!from || from.startsWith(DIR) || from === dest) return from || dest;
  try {
    const info = await FileSystem.getInfoAsync(dest);
    if (info.exists) return dest;
    await FileSystem.copyAsync({ from, to: dest });
    return dest;
  } catch {
    return from;
  }
}

function normalizeRecord(raw: any): PracticeHistoryRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id ?? "");
  if (!id) return null;
  const shotsFromLegacy: PracticeHistoryShot[] = Array.isArray(raw.shots)
    ? raw.shots.map((s: any) => ({
        uri: String(s?.uri ?? ""),
        title: String(s?.title ?? ""),
        description: String(s?.description ?? ""),
      })).filter((s: PracticeHistoryShot) => !!s.uri)
    : Array.isArray(raw.screenshotUris)
      ? (raw.screenshotUris as string[]).filter(Boolean).map((uri) => ({
          uri,
          title: "",
          description: "",
        }))
      : [];
  return {
    id,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    durationMin: raw.durationMin === 15 ? 15 : 30,
    sessionStartedAt:
      typeof raw.sessionStartedAt === "string" ? raw.sessionStartedAt : null,
    planTitle: String(raw.planTitle ?? "Practice plan"),
    planNotes: String(raw.planNotes ?? ""),
    clips: Array.isArray(raw.clips)
      ? raw.clips.map((c: any) => ({
          id: String(c?.id ?? ""),
          title: String(c?.title ?? "Video"),
        }))
      : [],
    shots: shotsFromLegacy,
    pdfUri: typeof raw.pdfUri === "string" ? raw.pdfUri : null,
  };
}

export async function listPracticeHistory(
  userId: string | null | undefined
): Promise<PracticeHistoryRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const rows = JSON.parse(raw) as unknown[];
    if (!Array.isArray(rows)) return [];
    return rows.map(normalizeRecord).filter(Boolean) as PracticeHistoryRecord[];
  } catch {
    return [];
  }
}

async function persist(
  userId: string | null | undefined,
  rows: PracticeHistoryRecord[]
): Promise<void> {
  await AsyncStorage.setItem(keyFor(userId), JSON.stringify(rows));
}

export async function savePracticeHistoryRecord(
  userId: string | null | undefined,
  input: {
    durationMin: 15 | 30;
    sessionStartedAt?: string | null;
    planTitle: string;
    planNotes: string;
    clips: PracticeHistoryClip[];
    shots: PracticeHistoryShot[];
    pdfUri?: string | null;
  }
): Promise<PracticeHistoryRecord> {
  const id = `ps_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const shots: PracticeHistoryShot[] = [];
  for (let i = 0; i < input.shots.length; i++) {
    const src = input.shots[i];
    if (!src?.uri) continue;
    const dest = await copyIntoSandbox(src.uri, `${id}_shot_${i}.jpg`);
    shots.push({
      uri: dest,
      title: String(src.title ?? "").trim(),
      description: String(src.description ?? "").trim(),
    });
  }
  let pdfUri: string | null = null;
  if (input.pdfUri) {
    pdfUri = await copyIntoSandbox(input.pdfUri, `${id}_plan.pdf`);
    await assertLocalFileIsPdf(pdfUri);
  }
  const record: PracticeHistoryRecord = {
    id,
    createdAt: new Date().toISOString(),
    durationMin: input.durationMin,
    sessionStartedAt: input.sessionStartedAt ?? null,
    planTitle: input.planTitle.trim() || "Practice plan",
    planNotes: input.planNotes.trim(),
    clips: input.clips,
    shots,
    pdfUri,
  };
  const prev = await listPracticeHistory(userId);
  await persist(userId, [record, ...prev].slice(0, 40));
  return record;
}

export async function deletePracticeHistoryRecord(
  userId: string | null | undefined,
  id: string
): Promise<void> {
  const prev = await listPracticeHistory(userId);
  const row = prev.find((r) => r.id === id);
  const next = prev.filter((r) => r.id !== id);
  await persist(userId, next);
  if (!row) return;
  const uris = [
    ...row.shots.map((s) => s.uri),
    row.pdfUri,
  ].filter(Boolean) as string[];
  for (const uri of uris) {
    try {
      if (uri.startsWith(DIR)) await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {
      /* ignore */
    }
  }
}

export async function localImageUriToDataUrl(uri: string): Promise<string | null> {
  try {
    const b64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const lower = uri.toLowerCase();
    const mime = lower.endsWith(".png")
      ? "image/png"
      : lower.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}
