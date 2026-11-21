(global as unknown as { __DEV__: boolean }).__DEV__ = false;
const post = jest.fn();
let netListener: ((s: { isConnected: boolean; isInternetReachable: boolean; type: string }) => void) | null = null;

jest.mock("../../../api/client", () => ({ apiClient: { post: (...a: unknown[]) => post(...a) } }));
jest.mock("../../../config/apiRoutes", () => ({ API_ROUTES: { report: { sessionRecordingLog: "/report/session-recording-log" } } }));
jest.mock("@sentry/react-native", () => ({}));
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    addEventListener: (fn: typeof netListener) => {
      netListener = fn;
      return () => {
        netListener = null;
      };
    },
  },
}));

import { recordRecordingFailure } from "../../../lib/sentry";
import { logRecordingEvent, setRecordingLogSession } from "../recordingEventLog";

describe("mobile recordingEventLog", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    post.mockReset();
    post.mockResolvedValue({});
    setRecordingLogSession(null);
  });
  afterEach(() => {
    setRecordingLogSession(null);
    jest.useRealTimers();
  });

  it("ignores events with no active lesson", () => {
    logRecordingEvent({ code: "capture_started", phase: "capture", level: "info", message: "x" });
    jest.runAllTimers();
    expect(post).not.toHaveBeenCalled();
  });

  it("batches info events, tags the platform, and sends errors at once", () => {
    setRecordingLogSession("s1");
    logRecordingEvent({ code: "a", phase: "capture", level: "info", message: "a" });
    expect(post).not.toHaveBeenCalled();
    logRecordingEvent({ code: "Bad Code!", phase: "capture", level: "error", message: "b" });
    jest.advanceTimersByTime(1);
    expect(post).toHaveBeenCalledTimes(1);
    const body = post.mock.calls[0][1];
    expect(body.platform).toBe("ios");
    expect(body.events.map((e: { code: string }) => e.code)).toEqual(["a", "bad_code_"]);
  });

  it("mirrors Sentry recording failures into the admin log", () => {
    setRecordingLogSession("s1");
    recordRecordingFailure({ stage: "native_start", code: "E_X", message: "denied", data: { platform: "ios" } });
    jest.advanceTimersByTime(1);
    const ev = post.mock.calls[0][1].events[0];
    expect(ev).toMatchObject({ code: "native_start", phase: "capture", level: "error" });
    expect(ev.detail.native_code).toBe("E_X");
  });

  it("treats a no-audio upload as a warning, not an error", () => {
    setRecordingLogSession("s1");
    recordRecordingFailure({ stage: "no_audio_upload", message: "video only" });
    jest.advanceTimersByTime(2100);
    expect(post.mock.calls[0][1].events[0].level).toBe("warn");
  });

  it("logs an offline transition but not the first reading", () => {
    setRecordingLogSession("s1");
    netListener?.({ isConnected: true, isInternetReachable: true, type: "wifi" });
    netListener?.({ isConnected: false, isInternetReachable: false, type: "none" });
    jest.advanceTimersByTime(2100);
    const codes = post.mock.calls[0][1].events.map((e: { code: string }) => e.code);
    expect(codes).toEqual(["network_offline"]);
  });

  it("never throws when the request fails", () => {
    post.mockRejectedValue(new Error("offline"));
    setRecordingLogSession("s1");
    expect(() => {
      logRecordingEvent({ code: "a", phase: "upload", level: "error", message: "a" });
      jest.advanceTimersByTime(5);
    }).not.toThrow();
  });
});
