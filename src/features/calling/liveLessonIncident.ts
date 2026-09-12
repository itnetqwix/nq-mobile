export type LiveLessonIncidentReason = "drop" | "js_crash" | "process_killed" | "failed";

export function liveLessonIncidentTitle(reason: LiveLessonIncidentReason): string {
  if (reason === "process_killed" || reason === "js_crash") {
    return "App crashed during live lesson";
  }
  if (reason === "failed") return "Live lesson call failed";
  return "Call dropped during live lesson";
}

/**
 * Unique per incident. Session-only keys are rejected by ops ingest as
 * duplicates, so a reconnect warning hides the later crash.
 */
export function liveLessonIncidentCorrelation(
  sessionId: string,
  reason: LiveLessonIncidentReason,
  at = Date.now()
): string {
  return `${sessionId}:${reason}:${at}`;
}
