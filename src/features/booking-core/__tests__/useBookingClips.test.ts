import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

jest.mock("../../instant-lesson/instantLessonClipsApi", () => ({
  fetchMyClipsForBooking: jest.fn().mockResolvedValue([{ _id: "a" }, { _id: "b" }, { _id: "c" }]),
}));
jest.mock("../../instant-lesson/booking-wizard/constants", () => ({ MAX_CLIPS: 2 }));

import { useBookingClips } from "../hooks/useBookingClips";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(visible = true) {
  let current!: ReturnType<typeof useBookingClips>;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Probe() {
    current = useBookingClips(visible);
    return null;
  }
  await act(async () => {
    TestRenderer.create(
      React.createElement(QueryClientProvider, { client }, React.createElement(Probe))
    );
  });
  // Let the clips query resolve before assertions.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return () => current;
}

describe("useBookingClips", () => {
  it("loads the locker when the wizard is visible", async () => {
    const get = await render(true);
    expect(get().flatClips).toHaveLength(3);
  });

  it("does not load while hidden", async () => {
    const get = await render(false);
    expect(get().flatClips).toHaveLength(0);
  });

  it("toggles selection and enforces the MAX_CLIPS limit", async () => {
    const get = await render();
    act(() => get().toggleClip("a"));
    act(() => get().toggleClip("b"));
    act(() => get().toggleClip("c")); // over the limit: ignored
    expect(get().selectedClipIds).toEqual(["a", "b"]);
    expect(get().selectedClips.map((c) => String(c._id))).toEqual(["a", "b"]);
    act(() => get().toggleClip("a")); // deselect
    expect(get().selectedClipIds).toEqual(["b"]);
  });

  it("resetClips clears the selection", async () => {
    const get = await render();
    act(() => get().toggleClip("a"));
    act(() => get().resetClips());
    expect(get().selectedClipIds).toEqual([]);
  });
});
