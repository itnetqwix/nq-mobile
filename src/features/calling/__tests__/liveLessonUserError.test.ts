import { toLiveLessonUserError } from "../liveLessonUserError";

describe("toLiveLessonUserError", () => {
  it("hides LiveKit signal timeout SDK copy", () => {
    const out = toLiveLessonUserError(
      "could not establish signal connection: room connection has timed out!"
    );
    expect(out.message.toLowerCase()).not.toMatch(/signal|timed out|livekit/);
    expect(out.canRetry).toBe(true);
  });

  it("hides media-server host details", () => {
    const out = toLiveLessonUserError(
      "LiveKit could not reach media server (livekit.netqwix.com): websocket failed"
    );
    expect(out.message).not.toMatch(/livekit\.netqwix|websocket/i);
    expect(out.canRetry).toBe(true);
  });

  it("keeps short human join-denied copy", () => {
    const out = toLiveLessonUserError(
      "This lesson is already active on another device."
    );
    expect(out.message).toMatch(/another device/i);
    expect(out.canRetry).toBe(false);
  });

  it("maps permission failures", () => {
    const out = toLiveLessonUserError("NotAllowedError: Permission denied");
    expect(out.message.toLowerCase()).toMatch(/camera|microphone|settings/);
  });
});
