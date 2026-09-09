import {
  formatTimerSeconds,
  resolveTimerDisplay,
  timerThresholdColor,
} from "../components/timeRemainingLogic";

const palette = {
  success: "green",
  warning: "orange",
  danger: "red",
  timerWaiting: "gray",
};

describe("timeRemainingLogic", () => {
  it("formats seconds like the web timer", () => {
    expect(formatTimerSeconds(null)).toBe("--:--");
    expect(formatTimerSeconds(65)).toBe("1:05");
    expect(formatTimerSeconds(0)).toBe("0:00");
    expect(formatTimerSeconds(14 * 60 + 32)).toBe("14:32");
  });

  it("uses the same green / orange / red thresholds as web", () => {
    expect(timerThresholdColor(301, true, palette)).toBe("green");
    expect(timerThresholdColor(300, true, palette)).toBe("orange");
    expect(timerThresholdColor(61, true, palette)).toBe("orange");
    expect(timerThresholdColor(60, true, palette)).toBe("red");
    expect(timerThresholdColor(null, false, palette)).toBe("gray");
  });

  it("shows starting countdown and pre-join zero like web", () => {
    expect(
      resolveTimerDisplay({
        waitingForStart: true,
        startingInSeconds: 3,
        bothUsersJoined: true,
        remainingSeconds: null,
        status: "waiting",
      })
    ).toBe("0:03");
    expect(
      resolveTimerDisplay({
        waitingForStart: false,
        startingInSeconds: null,
        bothUsersJoined: false,
        remainingSeconds: null,
        status: "waiting",
      })
    ).toBe("00:00");
  });
});
