import {
  computeFallbackRemainingSeconds,
  computeTimerBufferElapsed,
  computeTimerRemainingAtTick,
  deriveDurationSeconds,
  parseHHMMToMinutes,
  shouldAutoStartInstantTimer,
  TIMER_BUFFER_SECONDS,
} from "../lessonTimerLogic";

describe("lessonTimerLogic", () => {
  it("parses HH:mm session times", () => {
    expect(parseHHMMToMinutes("09:30")).toBe(570);
    expect(parseHHMMToMinutes("25:00")).toBeNull();
    expect(parseHHMMToMinutes("bad")).toBeNull();
  });

  it("derives duration from start/end Date fields", () => {
    const session = {
      start_time: "2026-07-08T10:00:00.000Z",
      end_time: "2026-07-08T11:00:00.000Z",
    };
    expect(deriveDurationSeconds(session)).toBe(3600);
  });

  it("derives instant lesson duration from duration_minutes", () => {
    expect(
      deriveDurationSeconds({ is_instant: true, duration_minutes: 30 })
    ).toBe(1800);
  });

  it("derives duration from HH:mm pair crossing midnight", () => {
    expect(
      deriveDurationSeconds({
        session_start_time: "23:00",
        session_end_time: "01:00",
      })
    ).toBe(7200);
  });

  it("ticks authoritative remaining down from anchor", () => {
    expect(
      computeTimerRemainingAtTick({
        baseRemainingSeconds: 300,
        tickStartMs: 1000,
        nowMs: 5000,
      })
    ).toBe(296);
  });

  it("computes fallback remaining after buffer", () => {
    const joinedAt = 0;
    const now = (TIMER_BUFFER_SECONDS + 10) * 1000;
    expect(
      computeFallbackRemainingSeconds({
        durationSeconds: 600,
        bothJoinedAtMs: joinedAt,
        nowMs: now,
      })
    ).toBe(590);
  });

  it("auto-starts instant timer only for trainer when ready", () => {
    const base = {
      isTrainer: true,
      isInstant: true,
      socketConnected: true,
      bothJoined: true,
      timerBufferElapsed: true,
      status: "waiting" as const,
      hasAuthoritativeRemaining: false,
      alreadyAutoStarted: false,
    };
    expect(shouldAutoStartInstantTimer(base)).toBe(true);
    expect(shouldAutoStartInstantTimer({ ...base, isTrainer: false })).toBe(false);
    expect(shouldAutoStartInstantTimer({ ...base, alreadyAutoStarted: true })).toBe(
      false
    );
    expect(
      shouldAutoStartInstantTimer({ ...base, hasAuthoritativeRemaining: true })
    ).toBe(false);
  });

  it("gates timerBufferElapsed on clipsInteractive when shared clips exist", () => {
    expect(
      computeTimerBufferElapsed({
        clipsInteractive: false,
        sessionPhaseLive: true,
        hasSharedClips: true,
      })
    ).toBe(false);
    expect(
      computeTimerBufferElapsed({
        clipsInteractive: true,
        sessionPhaseLive: true,
        hasSharedClips: true,
      })
    ).toBe(true);
    expect(
      computeTimerBufferElapsed({
        clipsInteractive: false,
        sessionPhaseLive: true,
        hasSharedClips: false,
      })
    ).toBe(true);
  });
});
