import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiClient } from "../api/client";
import { API_ROUTES } from "../config/apiRoutes";

/** Keep in sync with nq-backend-main/src/modules/analytics/productEvents.ts */
export type ProductEvent =
  | "trainer_profile_viewed"
  | "slot_selected"
  | "checkout_started"
  | "lesson_joined"
  | "rebook_clicked"
  | "waitlist_joined"
  | "package_viewed"
  | "store_review_prompt_shown"
  | "store_review_prompt_rate_tapped"
  | "store_review_prompt_snoozed"
  | "plan_nudge_shown"
  | "plan_nudge_clicked"
  | "plan_nudge_dismissed"
  | "plan_sheet_opened"
  | "plan_continue_shown"
  | "plan_continue_clicked"
  | "plan_continue_dismissed";

type QueuedEvent = {
  event: ProductEvent;
  trainer_id?: string;
  booking_id?: string;
  props?: Record<string, unknown>;
};

const ANON_KEY = "nq:anon-id";
const FLUSH_MS = 3000;
let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let anonId: string | null = null;

/** Shared with the PostHog SDK so pre-login activity merges into the user once they sign in. */
export async function anonymousId(): Promise<string> {
  if (anonId) return anonId;
  try {
    anonId = await AsyncStorage.getItem(ANON_KEY);
    if (!anonId) {
      anonId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      await AsyncStorage.setItem(ANON_KEY, anonId);
    }
  } catch {
    anonId = "anon";
  }
  return anonId;
}

async function flush() {
  timer = null;
  if (!queue.length) return;
  const events = queue.splice(0, 20);
  try {
    await apiClient.post(API_ROUTES.analytics.events, {
      source: "mobile",
      anonymous_id: await anonymousId(),
      events,
    });
  } catch {
    // ponytail: dropped on network failure; funnel money events are derived server-side anyway.
  }
  if (queue.length) timer = setTimeout(flush, FLUSH_MS);
}

/** Fire-and-forget funnel event; batched to the backend product_events store. */
export function track(event: ProductEvent, data: Omit<QueuedEvent, "event"> = {}): void {
  queue.push({ event, ...data });
  if (!timer) timer = setTimeout(flush, FLUSH_MS);
}
