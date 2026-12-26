/** Leaving a live lesson: never offer an end the API refuses, and keep a way out. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Alert } from "react-native";
import {
  endSessionEarly,
  fetchSessionDepartureStatus,
  initiateSessionDeparture,
  respondSessionDeparture,
} from "../../home/api/homeApi";
import { useMeetingPostCallFlow } from "../meeting/useMeetingPostCallFlow";
import { waitingAfterDeclineTitle } from "../lessonExitCopy";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("../../notifications/NotificationContext", () => ({
  NOTIFICATION_TYPES: { TRANSCATIONAL: "transactional" },
}));
jest.mock("../../home/api/homeApi", () => ({
  endSessionEarly: jest.fn(),
  initiateSessionDeparture: jest.fn(),
  respondSessionDeparture: jest.fn(),
  raiseSessionDepartureConcern: jest.fn(),
  fetchSessionDepartureStatus: jest.fn(async () => ({})),
  isSessionEndedFromDeparture: (res: { ended?: boolean }) => res?.ended === true,
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({
  getApiErrorMessage: (e: any, fallback: string) => e?.response?.data?.error ?? e?.message ?? fallback,
}));
jest.mock("../../ops/opsEventsApi", () => ({
  reportLiveLessonJourneyEvent: jest.fn(),
  reportOpsEvent: jest.fn(),
}));
jest.mock("../../../lib/queryInvalidation", () => ({ patchSessionInQueryCaches: jest.fn() }));
jest.mock("../postSessionRatingStore", () => ({ confirmViewerRated: jest.fn(async () => false) }));
jest.mock("../sessionLiveApi", () => ({
  fetchSessionHandoffSummary: jest.fn(),
  fetchSessionJoinReadiness: jest.fn(async () => ({})),
}));
jest.mock("../../instant-lesson/InstantLessonContext", () => {
  const lesson = { clearTraineeBooking: jest.fn(), clearTrainerIncoming: jest.fn() };
  return { useInstantLesson: () => lesson };
});
jest.mock("../callRejoinStore", () => ({ stopCallHeartbeat: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REFUSAL = "This lesson can only be marked as ended once you have both joined it.";
const apiError = (status: number, error: string) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { error } },
  });

const past = () => new Date(Date.now() - 10 * 60_000).toISOString();
const future = () => new Date(Date.now() + 10 * 60_000).toISOString();
const scheduled = (startsAt: string) => ({
  is_instant: false,
  start_time: startsAt,
  end_time: new Date(new Date(startsAt).getTime() + 3600_000).toISOString(),
  time_zone: "UTC",
});

type Flow = ReturnType<typeof useMeetingPostCallFlow>;
type Args = Parameters<typeof useMeetingPostCallFlow>[0];

function setup(over: Partial<Args> = {}) {
  const args = {
    socket: { on: jest.fn(), off: jest.fn(), emit: jest.fn() },
    lessonId: "lesson-1",
    myId: "me",
    isTrainer: false,
    peerEndedCall: false,
    lessonTimerStatus: "waiting",
    session: scheduled(past()),
    partnerInSession: false,
    endCall: jest.fn(),
    leaveCall: jest.fn(),
    onExit: jest.fn(),
    onPostCallFlowStart: jest.fn(),
    onDepartureInitiated: jest.fn(),
    onDepartureRefused: jest.fn(),
    pushLocalToast: jest.fn(),
    refreshSessionsAfterLessonEnd: jest.fn(),
    extensionReset: jest.fn(),
    ...over,
  } as unknown as Args;
  const ref: { flow: Flow; args: Args } = { flow: null as unknown as Flow, args };
  function Probe(props: Args) {
    ref.flow = useMeetingPostCallFlow(props);
    return null;
  }
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(React.createElement(Probe, args));
  });
  const update = (next: Partial<Args>) =>
    act(() => tree.update(React.createElement(Probe, { ...args, ...next })));
  return { ref, update, unmount: () => act(() => tree.unmount()) };
}

const alert = () => Alert.alert as jest.Mock;
const lastAlert = () => alert().mock.calls[alert().mock.calls.length - 1];
const settle = () => act(async () => void (await new Promise((r) => setImmediate(r))));
const reason = { reasonCode: "session_completed_early" } as never;

let mounted: Array<() => void> = [];
const start = (over: Partial<Args> = {}) => {
  const h = setup(over);
  mounted.push(h.unmount);
  return h;
};

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  mounted.forEach((u) => u());
  mounted = [];
});

describe("leave button", () => {
  it("offers to leave without ending when the partner never joined", () => {
    const { ref } = start();
    act(() => ref.flow.confirmExit());

    expect(ref.flow.leaveReasonOpen).toBe(false);
    const [title, body, buttons] = lastAlert();
    expect(title).toBe("Leave lesson?");
    expect(body).toMatch(/has not joined, so there is no lesson to end/);
    expect(buttons.map((b: { text: string }) => b.text)).toEqual(["Stay in lesson", "Leave lesson"]);

    act(() => buttons[1].onPress());
    expect(ref.args.socket!.emit).toHaveBeenCalledWith("ON_CALL_LEAVE", {
      sessionId: "lesson-1",
      userId: "me",
    });
    expect(ref.args.onExit).toHaveBeenCalledTimes(1);
    // A hang-up would ask the partner to stay or end.
    expect(ref.args.endCall).not.toHaveBeenCalled();
    expect(endSessionEarly).not.toHaveBeenCalled();
  });

  it("says why when the lesson has not started", () => {
    const { ref } = start({ session: scheduled(future()), partnerInSession: true });
    act(() => ref.flow.confirmExit());
    expect(ref.flow.leaveReasonOpen).toBe(false);
    expect(lastAlert()[1]).toMatch(/has not started yet/);
  });

  it("opens the end-session reason once both are in a started lesson", () => {
    const { ref } = start({ partnerInSession: true });
    act(() => ref.flow.confirmExit());
    expect(ref.flow.leaveReasonOpen).toBe(true);
    expect(alert()).not.toHaveBeenCalled();
  });

  it("counts a partner who joined and then dropped", () => {
    const { ref, update } = start({ partnerInSession: true });
    update({ partnerInSession: false });
    act(() => ref.flow.confirmExit());
    expect(ref.flow.leaveReasonOpen).toBe(true);
  });

});

// Both joining early starts the clock, but the API refuses every end before `start_time`.
describe("a running clock before the start time", () => {
  const inMs = (ms: number) => scheduled(new Date(Date.now() + ms).toISOString());
  const running = (session: Record<string, unknown>) =>
    start({ session, partnerInSession: true, lessonTimerStatus: "running" });
  const serverClock = (h: ReturnType<typeof setup>, aheadMs: number) => {
    const on = h.ref.args.socket!.on as jest.Mock;
    act(() =>
      on.mock.calls
        .filter(([event]) => event === "LESSON_STATE_SYNC")
        .forEach(([, handler]) => handler({ serverNow: Date.now() + aheadMs }))
    );
  };
  const offersEnd = (h: ReturnType<typeof setup>) => {
    act(() => h.ref.flow.confirmExit());
    return h.ref.flow.leaveReasonOpen;
  };

  it("does not offer End ten minutes early", () => {
    expect(offersEnd(running(inMs(10 * 60_000)))).toBe(false);
    expect(lastAlert()[1]).toMatch(/has not started yet/);
  });

  it("excuses a device up to 60 s behind when there is no server time", () => {
    expect(offersEnd(running(inMs(30_000)))).toBe(true);
  });

  it("goes by server time when the device is far behind", () => {
    const h = running(inMs(10 * 60_000));
    serverClock(h, 11 * 60_000);
    expect(offersEnd(h)).toBe(true);
  });

  it("goes by server time when the device is ahead", () => {
    const h = running(inMs(-2 * 60_000));
    serverClock(h, -5 * 60_000);
    expect(offersEnd(h)).toBe(false);
  });

  it("gives no 60 s allowance once server time is known", () => {
    const h = running(inMs(30_000));
    serverClock(h, 0);
    expect(offersEnd(h)).toBe(false);
  });

  it("blocks End in the partner-left sheet too", () => {
    const h = start({ session: inMs(10 * 60_000), lessonTimerStatus: "running" });
    expect(h.ref.flow.departure.endBlockedHint).toBe(
      "This lesson has not started yet, so it cannot be ended."
    );
  });
});

describe("the API refuses the end", () => {
  it("shows the server's message and does not start a departure", async () => {
    (endSessionEarly as jest.Mock).mockRejectedValue(apiError(400, REFUSAL));
    const { ref } = start({ partnerInSession: true });
    act(() => ref.flow.submitLeaveReason(reason));
    await settle();

    expect(lastAlert()[1]).toBe(REFUSAL);
    expect(lastAlert()[2].map((b: { text: string }) => b.text)).toEqual(["Stay in lesson", "Leave lesson"]);
    expect(initiateSessionDeparture).not.toHaveBeenCalled();
    expect(ref.args.endCall).not.toHaveBeenCalled();
    expect(ref.flow.awaitingPartnerEnd).toBe(false);
    expect(ref.args.onDepartureRefused).toHaveBeenCalled();
  });

  it("keeps the departure fallback for failures that are not a refusal", async () => {
    (endSessionEarly as jest.Mock).mockRejectedValue(new Error("Network Error"));
    (initiateSessionDeparture as jest.Mock).mockResolvedValue({});
    const { ref } = start({ partnerInSession: true });
    act(() => ref.flow.submitLeaveReason(reason));
    await settle();

    expect(initiateSessionDeparture).toHaveBeenCalled();
    expect(ref.flow.awaitingPartnerEnd).toBe(true);
    // A hang-up would shut the partner's call, and video would not return on rejoin.
    expect(ref.args.leaveCall).toHaveBeenCalledTimes(1);
    expect(ref.args.endCall).not.toHaveBeenCalled();
    expect(alert()).not.toHaveBeenCalled();
  });

  it("does not open the post-lesson screens from the waiting screen", async () => {
    (endSessionEarly as jest.Mock).mockRejectedValue(apiError(400, REFUSAL));
    const { ref } = start({ partnerInSession: true });
    act(() => ref.flow.skipWaitingAndEnd());
    await settle();

    expect(ref.args.onPostCallFlowStart).not.toHaveBeenCalled();
    // The call is already torn down here, so leaving is the only choice.
    expect(lastAlert()[1]).toBe(REFUSAL);
    expect(lastAlert()[2].map((b: { text: string }) => b.text)).toEqual(["Leave lesson"]);
  });

  it("shows the server's message when accepting the partner's departure is refused", async () => {
    (respondSessionDeparture as jest.Mock).mockRejectedValue(apiError(400, REFUSAL));
    const { ref } = start();
    await act(async () => void (await ref.flow.departure.respond(true)));

    expect(ref.flow.departure.respondError).toBe(REFUSAL);
    expect(ref.args.pushLocalToast).toHaveBeenCalledWith(
      expect.objectContaining({ description: REFUSAL })
    );
  });
});

describe("partner left before the start", () => {
  it("blocks the End choice with a reason", () => {
    const { ref } = start({ session: scheduled(future()) });
    expect(ref.flow.departure.endBlockedHint).toBe(
      "This lesson has not started yet, so it cannot be ended."
    );
  });

  it("leaves End available once the lesson has started", () => {
    const { ref } = start();
    expect(ref.flow.departure.endBlockedHint).toBeNull();
  });
});

// The server sends the answer to the whole lesson room, so both sides receive it.
describe("after \"Stay in lesson\"", () => {
  const status = (leaverId: string) => ({
    initiatedByUserId: leaverId,
    stayedActiveAt: new Date().toISOString(),
    pendingForUserId: null,
  });
  const answered = async (h: ReturnType<typeof setup>, stayerId: string) => {
    const on = h.ref.args.socket!.on as jest.Mock;
    await act(async () => {
      on.mock.calls
        .filter(([event]) => event === "SESSION_DEPARTURE_STAYED")
        .forEach(([, handler]) =>
          handler({ sessionId: "lesson-1", respondedByUserId: stayerId })
        );
      await new Promise((r) => setImmediate(r));
    });
  };
  const toasts = (h: ReturnType<typeof setup>) =>
    (h.ref.args.pushLocalToast as jest.Mock).mock.calls.map(([t]) => t.description);
  const fetchStatus = fetchSessionDepartureStatus as jest.Mock;

  it("does not tell the person who stayed that the partner chose to", async () => {
    fetchStatus.mockResolvedValue({ departure: status("them") });
    const h = start();
    await answered(h, "me");

    expect(h.ref.flow.partnerStayedAfterDeparture).toBe(false);
    expect(toasts(h).join(" ")).not.toMatch(/chose to stay/);
    expect(h.ref.flow.departure.showWaitingBanner).toBe(true);
  });

  it("tells only the person who left, once", async () => {
    fetchStatus.mockResolvedValue({ departure: status("me") });
    const h = start();
    await answered(h, "them");

    expect(h.ref.flow.partnerStayedAfterDeparture).toBe(true);
    expect(toasts(h)).toHaveLength(1);
    expect(toasts(h)[0]).toMatch(/chose to stay/);
    expect(h.ref.flow.departure.showWaitingBanner).toBe(false);
  });

  it("gives the person who stayed one notice for their own answer", async () => {
    fetchStatus.mockResolvedValue({ departure: status("them") });
    (respondSessionDeparture as jest.Mock).mockResolvedValue({ departure: status("them") });
    const h = start();
    await act(async () => void (await h.ref.flow.departure.respond(false)));
    await answered(h, "me");

    expect(toasts(h)).toHaveLength(1);
    expect(toasts(h)[0]).not.toMatch(/chose to stay/);
  });

  it("names who the waiting side is waiting for", () => {
    expect(waitingAfterDeclineTitle("Casey Expert")).toBe("Waiting for Casey Expert to rejoin");
  });
});

describe("the partner-left prompt and its reason form", () => {
  const fetchStatus = fetchSessionDepartureStatus as jest.Mock;
  const respond = respondSessionDeparture as jest.Mock;
  const pending = {
    departure: {
      initiatedByUserId: "them",
      initiatedByRole: "trainer",
      pendingForUserId: "me",
      stayedActiveAt: null,
    },
  };
  const nothingPending = {
    departure: { ...pending.departure, initiatedByUserId: null, pendingForUserId: null },
  };
  const NOT_PENDING = "No departure response is pending for you.";

  async function prompted() {
    fetchStatus.mockResolvedValue(pending);
    const h = start();
    await settle();
    act(() => h.ref.flow.setEndPartnerReasonOpen(true));
    expect(h.ref.flow.departure.prompt).not.toBeNull();
    return h;
  }
  const poll = (h: ReturnType<typeof setup>) =>
    act(async () => void (await h.ref.flow.departure.recoverPendingPrompt()));

  it.each([
    ["the leaver is back", nothingPending],
    ["there is no departure at all", { departure: null }],
  ])("closes when %s", async (_, answer) => {
    const h = await prompted();
    fetchStatus.mockResolvedValue(answer);
    await poll(h);

    expect(h.ref.flow.departure.prompt).toBeNull();
    expect(h.ref.flow.endPartnerReasonOpen).toBe(false);
  });

  it("stays through a failed status check", async () => {
    const h = await prompted();
    fetchStatus.mockRejectedValue(new Error("Network Error"));
    await poll(h);

    expect(h.ref.flow.departure.prompt).not.toBeNull();
    expect(h.ref.flow.endPartnerReasonOpen).toBe(true);
  });

  it("closes right after a refused answer when nothing is pending", async () => {
    const h = await prompted();
    respond.mockRejectedValue(apiError(400, NOT_PENDING));
    fetchStatus.mockResolvedValue(nothingPending);
    await act(async () => void (await h.ref.flow.departure.respond(false)));

    expect(h.ref.flow.departure.prompt).toBeNull();
    expect(h.ref.flow.endPartnerReasonOpen).toBe(false);
  });

  it("stays after a refused answer that is still owed", async () => {
    const h = await prompted();
    respond.mockRejectedValue(apiError(400, REFUSAL));
    await act(async () => void (await h.ref.flow.departure.respond(true)));

    expect(h.ref.flow.departure.prompt).not.toBeNull();
    expect(h.ref.flow.departure.respondError).toBe(REFUSAL);
  });
});

// The screen says "leave and open the lesson again from your dashboard": neither button ends it.
describe("the connection-lost screen", () => {
  const untouched = (h: ReturnType<typeof setup>) => {
    // `endCall` sends `close`: the partner's call shuts down and a departure is recorded.
    expect(h.ref.args.endCall).not.toHaveBeenCalled();
    expect(endSessionEarly).not.toHaveBeenCalled();
    expect(initiateSessionDeparture).not.toHaveBeenCalled();
  };

  it("leaves without hanging up, and tells the API to expect a rejoin", () => {
    const h = start({ partnerInSession: true });
    const exit = jest.fn();
    act(() => h.ref.flow.leaveLostConnection(exit));

    expect(h.ref.args.leaveCall).toHaveBeenCalledTimes(1);
    expect(h.ref.args.socket!.emit).toHaveBeenCalledWith("ON_CALL_LEAVE", {
      sessionId: "lesson-1",
      userId: "me",
    });
    expect(exit).toHaveBeenCalledTimes(1);
    untouched(h);
  });

  it("drops the old call before rejoining, without hanging up", () => {
    const h = start({ partnerInSession: true });
    const rejoin = jest.fn();
    act(() => h.ref.flow.rejoinLostConnection(rejoin));

    const leaveCall = h.ref.args.leaveCall as jest.Mock;
    expect(leaveCall).toHaveBeenCalledTimes(1);
    expect(leaveCall.mock.invocationCallOrder[0]).toBeLessThan(rejoin.mock.invocationCallOrder[0]);
    untouched(h);
  });

  it("is what both buttons run", () => {
    const surface = readFileSync(join(__dirname, "../meeting/MeetingSurface.tsx"), "utf8");
    const from = surface.indexOf("const handleReconnectFailedRejoin");
    const handlers = surface.slice(from, surface.indexOf("useEffect(", from));
    expect(handlers).toContain("rejoinLostConnection(onRejoinLesson)");
    expect(handlers).toContain("leaveLostConnection(exitMeetingWithRecording)");
    expect(handlers).not.toContain("endCall");
  });
});
