import { useLiveLessonUxState } from "../useLiveLessonUxState";

describe("useLiveLessonUxState", () => {
  const baseArgs = {
    cameraRevoked: false,
    partnerReconnecting: false,
    partnerInSession: true,
    hasRemoteStream: true,
    partnerDisconnected: false,
    peerDisplayName: "Alex",
    isTrainer: false,
    presence: {
      trainerConnected: true,
      traineeConnected: true,
      partnerConnected: true,
      partnerLeftKind: null,
      presenceMessage: null,
      presenceVariant: "info" as const,
      partnerReconnecting: false,
    },
    bothJoined: true,
    networkOnline: true,
    lessonTimer: {
      status: "running",
      pauseReason: null,
      remainingSeconds: 600,
    },
    extensionPhase: "idle" as const,
    departurePrompt: null,
    departureWaitingAfterDecline: false,
    departureRejoinSecondsLeft: null,
    socketReconnectFailed: false,
  };

  describe("connecting live video", () => {
    const waitingForVideo = { ...baseArgs, hasRemoteStream: false };

    it("no longer shows a text banner while the peer's video starts", () => {
      const state = useLiveLessonUxState(waitingForVideo);
      expect(state.statusBanner).toBeNull();
      expect(JSON.stringify(state).toLowerCase()).not.toContain("connecting live video");
    });

    it("flags the remote tile as connecting when the peer is in and video is pending", () => {
      expect(useLiveLessonUxState(waitingForVideo).remoteVideoConnecting).toBe(true);
    });

    it("is not connecting once the stream arrives, or if the peer turned the camera off", () => {
      expect(useLiveLessonUxState(baseArgs).remoteVideoConnecting).toBe(false);
      expect(
        useLiveLessonUxState({ ...waitingForVideo, remoteCameraOff: true }).remoteVideoConnecting
      ).toBe(false);
    });

    it("is not connecting while the peer is absent, reconnecting or disconnected", () => {
      expect(
        useLiveLessonUxState({ ...waitingForVideo, partnerInSession: false }).remoteVideoConnecting
      ).toBe(false);
      expect(
        useLiveLessonUxState({ ...waitingForVideo, partnerReconnecting: true })
          .remoteVideoConnecting
      ).toBe(false);
      expect(
        useLiveLessonUxState({ ...waitingForVideo, partnerDisconnected: true })
          .remoteVideoConnecting
      ).toBe(false);
    });

    it("stays silent for an enthusiast whose expert is already in the lesson", () => {
      const state = useLiveLessonUxState({
        ...waitingForVideo,
        partnerInSession: false,
        bothJoined: false,
      });
      expect(state.statusBanner).toBeNull();
    });
  });

  it("prioritizes departure prompt modal over extension waiting", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      departurePrompt: {
        sessionId: "s1",
        departedRole: "trainer",
        departedDisplayName: "Coach",
        rejoinDeadlineAt: new Date(Date.now() + 120_000).toISOString(),
        bookedEndAt: null,
      },
      presence: {
        ...baseArgs.presence,
        trainerConnected: false,
      },
      extensionPhase: "awaiting_trainer",
    });
    expect(state.activeModal).toBe("departure_prompt");
  });

  it("shows rejoin blocked when join code is departure_rejoin_blocked", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      joinCode: "departure_rejoin_blocked",
      joinBlockReason: "You have another session during this time.",
    });
    expect(state.activeModal).toBe("rejoin_blocked");
    expect(state.rejoinBlockedReason).toContain("another session");
  });

  it("suppresses rejoin blocked during ending / post-call", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      joinCode: "departure_rejoin_blocked",
      joinBlockReason: "You have another session during this time.",
      suppressRejoinBlockedModal: true,
    });
    expect(state.activeModal).toBeNull();
    expect(state.rejoinBlockedReason).toBeNull();
  });

  it("surfaces extension waiting for coach when trainer offline", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      presence: {
        ...baseArgs.presence,
        trainerConnected: false,
      },
      extensionPhase: "awaiting_trainer",
    });
    expect(state.showExtensionWaitingCoach).toBe(true);
    expect(state.activeModal).toBe("extension_waiting_coach");
  });

  it("maps legacy trainee_disconnected pause without claiming timer policy pause", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      isTrainer: true,
      lessonTimer: {
        status: "paused",
        pauseReason: "trainee_disconnected",
        remainingSeconds: 300,
      },
      presence: {
        ...baseArgs.presence,
        partnerLeftKind: "trainee",
        traineeConnected: false,
      },
    });
    expect(state.timerHint?.toLowerCase()).toContain("enthusiast");
    expect(state.timerHint?.toLowerCase()).not.toContain("paused —");
  });

  it("maps trainer_left pause to timer hint", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      lessonTimer: {
        status: "paused",
        pauseReason: "trainer_left",
        remainingSeconds: 300,
      },
      presence: {
        ...baseArgs.presence,
        partnerLeftKind: "trainer",
      },
    });
    expect(state.timerHint?.toLowerCase()).toContain("expert");
  });

  it("does not claim pause while extension is waiting on trainer", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      isTrainer: true,
      lessonTimer: {
        status: "running",
        pauseReason: null,
        remainingSeconds: 300,
      },
      extensionPhase: "awaiting_trainer",
    });
    expect(state.timerHint).toBeNull();
  });

  it("maps extension_accepted pause to paying hint", () => {
    const state = useLiveLessonUxState({
      ...baseArgs,
      isTrainer: true,
      lessonTimer: {
        status: "paused",
        pauseReason: "extension_accepted",
        remainingSeconds: 300,
      },
      extensionPhase: "awaiting_payment",
    });
    expect(state.timerHint?.toLowerCase()).toContain("paying to extend");
  });

  describe("extension grace (held at 0:00)", () => {
    const grace = (over: Record<string, unknown> = {}) => ({
      status: "paused",
      pauseReason: "extension_grace",
      remainingSeconds: 0,
      graceSecondsLeft: 102,
      ...over,
    });

    it("tells the Enthusiast to extend, with the countdown", () => {
      const state = useLiveLessonUxState({ ...baseArgs, lessonTimer: grace() });
      expect(state.timerHint).toContain("extend now");
      expect(state.timerHint).toContain("1:42");
    });

    it("tells the coach the Enthusiast has a window, not that it is paying yet", () => {
      const state = useLiveLessonUxState({ ...baseArgs, isTrainer: true, lessonTimer: grace() });
      expect(state.timerHint).toContain("waiting for the");
      expect(state.timerHint).toContain("1:42");
      expect(state.timerHint?.toLowerCase()).not.toContain("paying");
    });

    it("still reads sensibly before the first countdown tick arrives", () => {
      const state = useLiveLessonUxState({ ...baseArgs, lessonTimer: grace({ graceSecondsLeft: null }) });
      expect(state.timerHint).toContain("extend now");
      expect(state.timerHint).not.toContain("null");
    });

    it("an accepted request inside grace switches to the paying hint", () => {
      const state = useLiveLessonUxState({
        ...baseArgs,
        isTrainer: true,
        lessonTimer: grace({ pauseReason: "extension_accepted", graceSecondsLeft: null }),
        extensionPhase: "awaiting_payment",
      });
      expect(state.timerHint?.toLowerCase()).toContain("paying to extend");
    });
  });
});
