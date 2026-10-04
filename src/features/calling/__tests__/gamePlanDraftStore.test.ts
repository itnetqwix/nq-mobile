/** Game plan device-draft fallback: persist, sync as draft, never unpublish. */
const mockSave = jest.fn();
jest.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
jest.mock("../../../api/client", () => ({ apiClient: { post: jest.fn() } }));
jest.mock("../meetingReportApi", () => ({
  ...jest.requireActual("../meetingReportApi"),
  saveSessionGamePlan: (...args: unknown[]) => mockSave(...args),
}));
jest.mock("../../../lib/networkStatusStore", () => ({
  useNetworkOnline: () => true,
}));

import {
  clearGamePlanDraft,
  draftToPayload,
  readGamePlanDraft,
  syncPendingGamePlanDrafts,
  writeGamePlanDraft,
  markGamePlanEditorActive,
} from "../gamePlanDraftStore";
import { isRetryableRequestError } from "../meetingReportApi";

const base = {
  sessionId: "s1",
  trainerId: "t1",
  traineeId: "e1",
  title: "Forehand",
  topic: "",
  items: [{ imageUrl: "k.jpg", title: "a", description: "b" }],
  wasPublished: false,
  updatedAt: Date.now(),
};

describe("gamePlanDraftStore", () => {
  beforeEach(async () => {
    mockSave.mockReset();
    await clearGamePlanDraft("s1");
    await clearGamePlanDraft("s2");
  });

  it("round-trips and prunes expired drafts", async () => {
    await writeGamePlanDraft(base);
    expect((await readGamePlanDraft("s1"))?.title).toBe("Forehand");
    await writeGamePlanDraft({ ...base, sessionId: "s2", updatedAt: 1 });
    expect(await readGamePlanDraft("s2")).toBeNull();
  });

  it("defaults empty titles in the payload", () => {
    const p = draftToPayload({ ...base, title: " " }, true);
    expect(p.title).toBe("Lesson Game Plan");
    expect(p.topic).toBe("Lesson Game Plan");
  });

  it("syncs unpublished drafts as server drafts and clears them", async () => {
    mockSave.mockResolvedValue({});
    await writeGamePlanDraft(base);
    expect(await syncPendingGamePlanDrafts("t1")).toBe(1);
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ publish: false }));
    expect(await readGamePlanDraft("s1")).toBeNull();
  });

  it("keeps the draft when the server is unreachable", async () => {
    mockSave.mockRejectedValue(new Error("Network Error"));
    await writeGamePlanDraft(base);
    expect(await syncPendingGamePlanDrafts("t1")).toBe(0);
    expect(await readGamePlanDraft("s1")).not.toBeNull();
  });

  it("never pushes published plans or open editors", async () => {
    await writeGamePlanDraft({ ...base, wasPublished: true });
    await writeGamePlanDraft({ ...base, sessionId: "s2" });
    markGamePlanEditorActive("s2", true);
    expect(await syncPendingGamePlanDrafts("t1")).toBe(0);
    expect(mockSave).not.toHaveBeenCalled();
    markGamePlanEditorActive("s2", false);
  });
});

describe("isRetryableRequestError", () => {
  it("retries network/5xx/429, not 4xx", () => {
    expect(isRetryableRequestError(new Error("Network Error"))).toBe(true);
    expect(isRetryableRequestError({ response: { status: 503 } })).toBe(true);
    expect(isRetryableRequestError({ response: { status: 429 } })).toBe(true);
    expect(isRetryableRequestError({ response: { status: 400 } })).toBe(false);
    expect(isRetryableRequestError({ response: { status: 401 } })).toBe(false);
  });
});
