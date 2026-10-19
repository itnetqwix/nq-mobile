import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useShallow } from "zustand/react/shallow";

import { useRecordingUploadStore } from "../../../stores/recordingUploadStore";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Regression for MOBILE-APPLICATION-A: EarlyEndReasonModal selected a freshly built array from a
 * zustand v5 store, which re-rendered until "Maximum update depth exceeded".
 */
describe("recording upload store selectors", () => {
  const failed = (s: ReturnType<typeof useRecordingUploadStore.getState>) =>
    Object.values(s.uploads).filter((u) => u.status === "failed");

  beforeEach(() => {
    useRecordingUploadStore.setState({
      uploads: {
        "file:///a.mp4": { localUri: "file:///a.mp4", status: "failed" } as any,
        "file:///b.mp4": { localUri: "file:///b.mp4", status: "uploading" } as any,
      },
    });
  });

  it("renders a failed-uploads selector wrapped in useShallow without looping", () => {
    let seen = 0;
    function Probe() {
      const items = useRecordingUploadStore(useShallow(failed));
      seen = items.length;
      return null;
    }
    expect(() => act(() => void TestRenderer.create(<Probe />))).not.toThrow();
    expect(seen).toBe(1);
  });

  it("documents the bug: the bare selector throws a max-update-depth error", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    function Bad() {
      useRecordingUploadStore(failed);
      return null;
    }
    expect(() => act(() => void TestRenderer.create(<Bad />))).toThrow(/Maximum update depth|getSnapshot/i);
    spy.mockRestore();
  });
});
