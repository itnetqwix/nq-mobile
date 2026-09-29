import type { RescheduleInfo } from "../../features/home/api/homeApi";

export function getRescheduleInfo(session: any): RescheduleInfo | null {
  const info = session?.reschedule;
  return info && typeof info === "object" ? (info as RescheduleInfo) : null;
}

/** The open coach-approval request on a confirmed session, if any. */
export function getPendingRescheduleRequest(session: any) {
  const request = getRescheduleInfo(session)?.request;
  return request?.status === "pending" ? request : null;
}

/** Booked length in minutes from the HH:mm strings (wraps past midnight). */
export function sessionDurationMinutes(session: any): number | null {
  const toMin = (v: unknown) => {
    const [h, m] = String(v ?? "").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h! * 60 + m! : null;
  };
  const start = toMin(session?.session_start_time);
  const end = toMin(session?.session_end_time);
  if (start == null || end == null) {
    const d = Number(session?.duration_minutes ?? session?.duration);
    return Number.isFinite(d) && d > 0 ? d : null;
  }
  const mins = end - start;
  return mins > 0 ? mins : mins + 24 * 60;
}
