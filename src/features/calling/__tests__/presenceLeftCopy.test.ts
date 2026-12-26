/** The banner for a partner who left says what the lesson clock is doing. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useSessionPresence } from "../useSessionPresence";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function bannerAfter(event: Record<string, unknown>) {
  const socket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
  const ref: { message: string | null } = { message: null };
  function Probe() {
    ref.message = useSessionPresence({
      socket: socket as never,
      sessionId: "lesson-1",
      peerId: "them",
      isTrainer: true,
      peerDisplayName: "Erin",
    }).presenceMessage;
    return null;
  }
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(React.createElement(Probe));
  });
  // The API sends both for one leave; the later one must not undo the earlier.
  for (const wanted of ["PARTICIPANT_STATUS_CHANGED", "PARTICIPANT_LEFT"]) {
    act(() => {
      socket.on.mock.calls
        .filter(([name]) => name === wanted)
        .forEach(([, handler]) =>
          handler({ sessionId: "lesson-1", userId: "them", role: "trainee", ...event })
        );
    });
  }
  const { message } = ref;
  act(() => tree.unmount());
  return message;
}

// What the API sends when the Enthusiast leaves on purpose: held, with no restart time.
it("says the timer is paused when it is held until they rejoin", () => {
  const message = bannerAfter({
    status: "disconnected",
    leaveKind: "voluntary",
    timerPaused: true,
    rejoinGraceEndsAt: null,
  });
  expect(message).toMatch(/timer paused/);
  expect(message).not.toMatch(/still running/);
});

it("still says the timer is running when the API did not stop it", () => {
  const message = bannerAfter({
    status: "disconnected",
    leaveKind: "disconnect",
    timerPaused: false,
    rejoinGraceEndsAt: null,
  });
  expect(message).toMatch(/still running/);
});
