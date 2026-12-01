import { voiceLabel, voiceSummary, voiceTone } from "../voicePresence";

describe("voicePresence", () => {
  it("muted wins over a stale level", () => {
    expect(voiceTone(true, 0.9)).toBe("muted");
  });
  it("quiet is idle, loud is speaking", () => {
    expect(voiceTone(false, 0)).toBe("idle");
    expect(voiceTone(false, 0.5)).toBe("speaking");
  });
  it("summarises who is talking, including both", () => {
    expect(voiceSummary("speaking", "speaking")).toBe("both");
    expect(voiceSummary("speaking", "idle")).toBe("me");
    expect(voiceSummary("muted", "speaking")).toBe("peer");
    expect(voiceSummary("idle", "muted")).toBe("none");
  });
  it("label mentions overlap and mutes", () => {
    expect(voiceLabel("both", "speaking", "speaking", "Coach")).toBe(
      "You and Coach are speaking"
    );
    expect(voiceLabel("none", "muted", "muted", "Coach")).toBe(
      "No one is speaking. You are muted. Coach is muted"
    );
  });
});
