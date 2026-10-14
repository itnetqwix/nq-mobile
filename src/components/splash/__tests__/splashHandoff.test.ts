import { SPLASH_EXIT_ANIMATION_MS, SPLASH_MAX_WAIT_MS, SPLASH_MIN_DISPLAY_MS } from "../splashConstants";
import {
  __resetAppShellReadyForTests,
  __resetSplashCalmForTests,
  isAppShellReady,
  onAppShellReady,
  signalAppShellReady,
  signalSplashCalm,
  waitForJsIdle,
  whenSplashCalm,
} from "../splashHandoff";
import {
  CALM_MS,
  CONTENT_EXIT_MS,
  HANDOFF_MAX_WAIT_MS,
  HANDOFF_SETTLE_MS,
  IRIS_DELAY_MS,
  IRIS_MS,
  REVEAL_MS,
  REVEAL_REDUCED_MS,
} from "../splashMotion";

beforeEach(() => {
  __resetAppShellReadyForTests();
  __resetSplashCalmForTests();
});

describe("app shell ready signal", () => {
  it("notifies listeners once when the shell becomes ready", () => {
    const fn = jest.fn();
    onAppShellReady(fn);
    expect(fn).not.toHaveBeenCalled();

    signalAppShellReady();
    signalAppShellReady();

    expect(fn).toHaveBeenCalledTimes(1);
    expect(isAppShellReady()).toBe(true);
  });

  it("calls a late subscriber immediately (shell was ready before the gate subscribed)", () => {
    signalAppShellReady();
    const fn = jest.fn();
    onAppShellReady(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not call an unsubscribed listener", () => {
    const fn = jest.fn();
    const off = onAppShellReady(fn);
    off();
    signalAppShellReady();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("splash calm signal (deferred start-up work)", () => {
  it("runs deferred work once, only when the splash goes calm", () => {
    const fn = jest.fn();
    whenSplashCalm(fn);
    expect(fn).not.toHaveBeenCalled();

    signalSplashCalm();
    signalSplashCalm();

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("runs work registered after the splash already went calm immediately", () => {
    signalSplashCalm();
    const fn = jest.fn();
    whenSplashCalm(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not run work that was unsubscribed (e.g. the root unmounted first)", () => {
    const fn = jest.fn();
    const off = whenSplashCalm(fn);
    off();
    signalSplashCalm();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("waitForJsIdle", () => {
  let now = 0;
  let frames: Array<() => void> = [];

  beforeEach(() => {
    jest.useFakeTimers();
    now = 0;
    frames = [];
    jest.spyOn(Date, "now").mockImplementation(() => now);
    (global as unknown as { requestAnimationFrame: (cb: () => void) => number }).requestAnimationFrame = (cb) => {
      frames.push(cb);
      return frames.length;
    };
    (global as unknown as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame = () => {
      frames = [];
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** Advance one JS frame of `ms` and run whatever was scheduled for it. */
  const frame = (ms: number) => {
    now += ms;
    const run = frames;
    frames = [];
    run.forEach((cb) => cb());
  };

  it("fires after enough consecutive smooth frames", () => {
    const onIdle = jest.fn();
    waitForJsIdle(onIdle, { stableFrames: 3, frameMs: 26, maxMs: 5000 });
    frame(16);
    frame(16);
    expect(onIdle).not.toHaveBeenCalled();
    frame(16);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("resets the count on a janky frame", () => {
    const onIdle = jest.fn();
    waitForJsIdle(onIdle, { stableFrames: 3, frameMs: 26, maxMs: 5000 });
    frame(16);
    frame(16);
    frame(120); // hitch
    frame(16);
    frame(16);
    expect(onIdle).not.toHaveBeenCalled();
    frame(16);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("gives up waiting after maxMs so a janky device is never blocked", () => {
    const onIdle = jest.fn();
    waitForJsIdle(onIdle, { stableFrames: 3, frameMs: 26, maxMs: 1000 });
    frame(120);
    jest.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    frame(16);
    frame(16);
    frame(16);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("does not fire after being cancelled", () => {
    const onIdle = jest.fn();
    const cancel = waitForJsIdle(onIdle, { stableFrames: 2, frameMs: 26, maxMs: 1000 });
    cancel();
    jest.advanceTimersByTime(2000);
    expect(onIdle).not.toHaveBeenCalled();
  });
});

describe("splash hand-off timing", () => {
  it("uses the iris reveal length as the splash exit animation", () => {
    expect(SPLASH_EXIT_ANIMATION_MS).toBe(REVEAL_MS);
    expect(REVEAL_MS).toBe(IRIS_DELAY_MS + IRIS_MS);
  });

  it("starts the iris while the content is still lifting, so the two overlap smoothly", () => {
    expect(IRIS_DELAY_MS).toBeLessThan(CONTENT_EXIT_MS);
  });

  it("makes the Reduce-Motion dissolve shorter than the full reveal", () => {
    expect(REVEAL_REDUCED_MS).toBeLessThan(REVEAL_MS);
  });

  it("keeps the calm beat short and the settle shorter than the idle cap", () => {
    expect(CALM_MS).toBeLessThanOrEqual(200);
    expect(HANDOFF_MAX_WAIT_MS).toBeGreaterThan(HANDOFF_SETTLE_MS * 4);
  });

  it("bounds the worst case: boot failsafe + calm + handoff cap + reveal stays under ~12s", () => {
    expect(SPLASH_MAX_WAIT_MS).toBeGreaterThan(SPLASH_MIN_DISPLAY_MS);
    expect(SPLASH_MAX_WAIT_MS + CALM_MS + HANDOFF_MAX_WAIT_MS + 600 + REVEAL_MS).toBeLessThan(12_000);
  });
});
