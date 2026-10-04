/**
 * Device-side safety net for trainer game plans (web parity). Edits are mirrored
 * to AsyncStorage until the server confirms a save; unsynced drafts are pushed
 * as server drafts when connectivity returns.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect } from "react";
import { AppState } from "react-native";
import { saveSessionGamePlan } from "./meetingReportApi";
import type { ReportScreenshotItem } from "./reportDataUtils";
import { useNetworkOnline } from "../../lib/networkStatusStore";

export type GamePlanLocalDraft = {
  sessionId: string;
  trainerId: string;
  traineeId: string;
  title: string;
  topic: string;
  items: ReportScreenshotItem[];
  /** Server copy was already published — never auto-push as draft (would unpublish). */
  wasPublished: boolean;
  updatedAt: number;
};

const PREFIX = "nq.gamePlanDraft.v1:";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Sessions whose editor is open — background sync must not race the editor's own save. */
const activeEditors = new Set<string>();

export function markGamePlanEditorActive(sessionId: string, active: boolean) {
  if (active) activeEditors.add(sessionId);
  else activeEditors.delete(sessionId);
}

export async function readGamePlanDraft(sessionId: string): Promise<GamePlanLocalDraft | null> {
  if (!sessionId) return null;
  try {
    const raw = await AsyncStorage.getItem(PREFIX + sessionId);
    if (!raw) return null;
    const d = JSON.parse(raw) as GamePlanLocalDraft;
    if (!d || d.sessionId !== sessionId || !Array.isArray(d.items)) return null;
    if (Date.now() - Number(d.updatedAt || 0) > MAX_AGE_MS) {
      await AsyncStorage.removeItem(PREFIX + sessionId);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export async function writeGamePlanDraft(draft: GamePlanLocalDraft): Promise<void> {
  if (!draft.sessionId) return;
  try {
    await AsyncStorage.setItem(PREFIX + draft.sessionId, JSON.stringify(draft));
  } catch {
    /* noop */
  }
}

export async function clearGamePlanDraft(sessionId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + sessionId);
  } catch {
    /* noop */
  }
}

export async function listGamePlanDrafts(trainerId: string): Promise<GamePlanLocalDraft[]> {
  let keys: readonly string[] = [];
  try {
    keys = await AsyncStorage.getAllKeys();
  } catch {
    return [];
  }
  const out: GamePlanLocalDraft[] = [];
  for (const key of keys) {
    if (!key.startsWith(PREFIX)) continue;
    const d = await readGamePlanDraft(key.slice(PREFIX.length));
    if (d && String(d.trainerId) === String(trainerId)) out.push(d);
  }
  return out;
}

export function draftToPayload(d: GamePlanLocalDraft, publish: boolean) {
  const title = d.title.trim() || "Lesson Game Plan";
  return {
    sessions: d.sessionId,
    trainer: d.trainerId,
    trainee: d.traineeId,
    title,
    topic: d.topic.trim() || title,
    reportData: d.items.map((i) => ({
      imageUrl: i.imageUrl,
      title: i.title ?? "",
      description: i.description ?? "",
    })),
    publish,
  };
}

/** Push one local draft to the server as an unpublished draft; clears it on success. */
export async function syncGamePlanDraft(d: GamePlanLocalDraft): Promise<boolean> {
  if (d.wasPublished) return false;
  try {
    await saveSessionGamePlan(draftToPayload(d, false));
    // Only clear if nothing newer was written while the request was in flight.
    if ((await readGamePlanDraft(d.sessionId))?.updatedAt === d.updatedAt) {
      await clearGamePlanDraft(d.sessionId);
    }
    return true;
  } catch {
    return false;
  }
}

let syncing = false;

export async function syncPendingGamePlanDrafts(trainerId: string): Promise<number> {
  if (syncing || !trainerId) return 0;
  syncing = true;
  let synced = 0;
  try {
    for (const d of await listGamePlanDrafts(trainerId)) {
      if (d.wasPublished || activeEditors.has(d.sessionId)) continue;
      if (await syncGamePlanDraft(d)) synced++;
    }
  } finally {
    syncing = false;
  }
  return synced;
}

/** Flush unsynced game plans on sign-in, reconnect, and app foreground. */
export function useGamePlanDraftSync(trainerId: string | null): void {
  const online = useNetworkOnline();
  useEffect(() => {
    if (trainerId && online) void syncPendingGamePlanDrafts(trainerId);
  }, [trainerId, online]);
  useEffect(() => {
    if (!trainerId) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void syncPendingGamePlanDrafts(trainerId);
    });
    return () => sub.remove();
  }, [trainerId]);
}
