import type { AppColors } from "../../../theme";
import type { IconName } from "@/components/ui";
import {
  listViewerRecordingTakes,
  pickViewerRecordingTake,
  type ViewerRecordingTake,
} from "./sessionRecordingTake";

/** Pure helpers for the Game plans / Session recordings lists (formatting, kind badges, take selection). */

export type SessionRecordingTake = ViewerRecordingTake;

export function formatReportDate(
  id: { month?: number; day?: number; year?: number } | null | undefined,
  reportsFallback: string
): string {
  if (!id?.year) return reportsFallback;
  const m = id.month ?? 1;
  const d = id.day ?? 1;
  const y = id.year;
  try {
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return `${m}/${d}/${y}`;
  }
}

export type KindType = "image" | "pdf" | "video" | "audio" | "none";

export type KindMeta = {
  icon: IconName;
  label: string;
  color: string;
  bg: string;
};

export function getKindMeta(
  kind: KindType,
  palette: AppColors,
  t: (key: string, opts?: Record<string, unknown>) => string
): KindMeta {
  switch (kind) {
    case "image":
      return {
        icon: "image-outline",
        label: t("gamePlans.badgeImage"),
        color: palette.success,
        bg: palette.successSubtle,
      };
    case "pdf":
      return {
        icon: "document-text-outline",
        label: t("gamePlans.badgePdf"),
        color: palette.warning,
        bg: palette.warningSubtle,
      };
    case "video":
      return {
        icon: "videocam-outline",
        label: t("gamePlans.badgeRecording"),
        color: palette.info,
        bg: palette.infoSubtle,
      };
    case "audio":
      return {
        icon: "musical-notes-outline",
        label: t("gamePlans.badgeAudio"),
        color: palette.accentPurple,
        bg: palette.accentPurpleSubtle,
      };
    default:
      return {
        icon: "document-outline",
        label: t("gamePlans.badgePlan"),
        color: palette.textMuted,
        bg: palette.surfaceMuted,
      };
  }
}

export function formatLessonDate(raw: unknown): string | null {
  if (!raw) return null;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
}

export function formatRelativeUpdated(
  raw: unknown,
  t: (key: string, opts?: Record<string, unknown>) => string
): string | null {
  if (!raw) return null;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    const diffMs = Date.now() - d.getTime();
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 1) return t("gamePlans.updatedJustNow", { defaultValue: "Updated just now" });
    if (mins < 60) {
      return t("gamePlans.updatedMinutesAgo", {
        count: mins,
        defaultValue: "Updated {{count}}m ago",
      });
    }
    const hrs = Math.floor(mins / 60);
    if (hrs < 48) {
      return t("gamePlans.updatedHoursAgo", {
        count: hrs,
        defaultValue: "Updated {{count}}h ago",
      });
    }
    return t("gamePlans.updatedOn", {
      date: d.toLocaleDateString(),
      defaultValue: "Updated {{date}}",
    });
  } catch {
    return null;
  }
}

export function isRecentlyUpdated(raw: unknown): boolean {
  if (!raw) return false;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return false;
    const hrs = (Date.now() - d.getTime()) / (60 * 60 * 1000);
    return hrs < 48;
  } catch {
    return false;
  }
}

export type SessionPlanMeta = {
  _id?: string;
  report?: string;
  sessionRecordingUrl?: string;
  start_time?: string;
  duration_minutes?: number;
  total_extended_minutes?: number;
  is_instant?: boolean;
  game_plan_pdf_status?: "idle" | "pending" | "ready" | "failed";
  game_plan_pdf_version?: number | string;
};

export function visibleTake(
  item: Record<string, unknown>,
  viewerId?: string | null
): SessionRecordingTake | null {
  const takes = item.session_recordings as SessionRecordingTake[] | undefined;
  return pickViewerRecordingTake(takes, viewerId);
}

export function visibleTakes(
  item: Record<string, unknown>,
  viewerId?: string | null
): SessionRecordingTake[] {
  const takes = item.session_recordings as SessionRecordingTake[] | undefined;
  return listViewerRecordingTakes(takes, viewerId);
}

export function hasSessionRecording(
  item: Record<string, unknown>,
  viewerId?: string | null
): boolean {
  if (visibleTake(item, viewerId)) return true;
  // Legacy shared URL only counts on recordings page when no takes array yet.
  const session = item.session as SessionPlanMeta | undefined;
  const rec = session?.sessionRecordingUrl ?? item.sessionRecordingUrl;
  return typeof rec === "string" && rec.length > 0;
}

export function isPdfPlanItem(item: Record<string, unknown>): boolean {
  const session = item.session as SessionPlanMeta | undefined;
  if (session?.report) return true;
  const pdfStatus = String(session?.game_plan_pdf_status ?? "");
  return pdfStatus === "pending" || pdfStatus === "ready" || pdfStatus === "failed";
}

export function recordingDurationLabel(
  session: SessionPlanMeta | undefined,
  take?: SessionRecordingTake | null
): string | null {
  const takeSecs = Number(take?.duration_seconds ?? 0);
  if (takeSecs > 0) {
    const mins = Math.max(1, Math.round(takeSecs / 60));
    return `${mins} min`;
  }
  const mins =
    Number(session?.duration_minutes ?? 0) + Number(session?.total_extended_minutes ?? 0);
  if (mins > 0) return `${mins} min`;
  return null;
}

