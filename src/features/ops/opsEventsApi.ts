import { apiClient } from "../../api/client";
import { getClientSnapshot } from "./clientSnapshot";

export type ReportOpsEventInput = {
  event_type: string;
  category?: string;
  severity?: string;
  session_id?: string;
  title?: string;
  summary?: string;
  payload?: Record<string, unknown>;
  correlation_id?: string;
};

/** Fire-and-forget client ops telemetry. */
export function reportOpsEvent(input: ReportOpsEventInput): void {
  const snapshot = getClientSnapshot();
  void apiClient
    .post("/ops/events/report", {
      ...input,
      client: {
        ...snapshot,
        // Kept as the value earlier builds sent; the real OS is in os_platform.
        platform: "react-native",
        os_platform: snapshot.platform,
      },
    })
    .catch((err) => {
      console.warn("[opsEventsApi]", input.event_type, err?.message);
    });
}

export function reportLiveLessonJourneyEvent(input: {
  event_type: string;
  session_id: string;
  title?: string;
  summary?: string;
  payload?: Record<string, unknown>;
  correlation_id?: string;
}): void {
  if (!input.session_id) return;
  reportOpsEvent(input);
}
