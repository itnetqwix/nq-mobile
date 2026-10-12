import type { TFunction } from "i18next";

/** Small pure formatting helpers for the chat room (times, durations, last-seen text). */

export function formatTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function formatDuration(ms: number): string {
  const secs = Math.floor(ms / 1000);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatLastSeenRelative(dateStr: string | null | undefined, t: TFunction): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return t("chats.room.lastSeenJustNow");
    if (diffMin < 60) return t("chats.room.lastSeenMinutes", { count: diffMin });
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return t("chats.room.lastSeenHours", { count: diffHrs });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
