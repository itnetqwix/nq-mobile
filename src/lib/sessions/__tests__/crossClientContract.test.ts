/**
 * Cross-client contract parity — keep in sync with netqwix_frontend_v2.
 * Run: npx jest src/lib/sessions/__tests__/crossClientContract.test.ts
 */
import { LESSON_CLIP_DELIVERY, BOOKING_SOCKET_EVENTS } from "../sessionContract";
import {
  INSTANT_ACCEPT_WINDOW_MS,
  INSTANT_JOIN_AFTER_ACCEPT_MS,
  INSTANT_BUFFER_AFTER_SESSION_MS,
  INSTANT_ALLOWED_DURATIONS,
} from "../instantLessonConstants";
import { NOTIFICATION_KIND_AUDIENCE } from "../../notifications/notificationAudience";
import { REFUND_REASON_I18N_KEYS } from "../refundReasonLabels";

describe("crossClientContract", () => {
  it("keeps HLS deferred and instant timers aligned with web", () => {
    expect(LESSON_CLIP_DELIVERY.HLS_ABR_DEFERRED).toBe(true);
    expect(LESSON_CLIP_DELIVERY.PHASE).toBe(1);
    expect(BOOKING_SOCKET_EVENTS.STATUS_UPDATED).toBe("BOOKING_STATUS_UPDATED");
    expect(INSTANT_ACCEPT_WINDOW_MS).toBe(2 * 60 * 1000);
    expect(INSTANT_JOIN_AFTER_ACCEPT_MS).toBe(30 * 1000);
    expect(INSTANT_BUFFER_AFTER_SESSION_MS).toBe(15 * 60 * 1000);
    expect([...INSTANT_ALLOWED_DURATIONS]).toEqual([15, 30, 45, 60, 90]);
  });

  it("keeps scheduled auto-cancel kinds + audiences", () => {
    expect(NOTIFICATION_KIND_AUDIENCE.instant_lesson_request).toBe("trainer");
    expect(NOTIFICATION_KIND_AUDIENCE.scheduled_unconfirmed_expired).toBe(
      "trainee"
    );
    expect(NOTIFICATION_KIND_AUDIENCE.scheduled_overlap_superseded).toBe(
      "trainee"
    );
    expect(REFUND_REASON_I18N_KEYS.scheduled_unconfirmed_expired).toBeTruthy();
    expect(REFUND_REASON_I18N_KEYS.scheduled_overlap_superseded).toBeTruthy();
  });
});
