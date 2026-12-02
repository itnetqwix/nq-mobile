import { planClipLimit, suggestPlanForClip } from "../clipLimit";
import { clearUploadBlocked, isUploadBlocked, markUploadBlocked, UPLOAD_BLOCKED_WINDOW_MS } from "../uploadBlockedStore";

const MB = 1024 * 1024;
const plan = (id: string, trainee: number, trainer: number) => ({
  id,
  label: id,
  quotaBytes: 0,
  monthlyPrice: 0,
  yearlyPrice: 0,
  yearlySavingsPercent: 0,
  entitlements: { maxClipFileBytes: trainee * MB, maxClipFileBytesTrainer: trainer * MB },
});
const info = (planId: string, role?: string) => ({
  planId,
  role,
  plans: [plan("free", 50, 50), plan("plus_5gb", 100, 200), plan("pro_10gb", 250, 500), plan("max_25gb", 500, 1024)],
});

describe("suggestPlanForClip", () => {
  it("suggests the smallest higher plan that actually fits the file", () => {
    expect(suggestPlanForClip(info("free"), 80 * MB)).toMatchObject({ planId: "plus_5gb" });
    expect(suggestPlanForClip(info("free"), 200 * MB)).toMatchObject({ planId: "pro_10gb" });
  });
  it("uses the trainer cap for trainers", () => {
    expect(suggestPlanForClip(info("free", "trainer"), 150 * MB)).toMatchObject({ planId: "plus_5gb" });
  });
  it("offers nothing when no plan would fit, or the user is already on top", () => {
    expect(suggestPlanForClip(info("free"), 900 * MB)).toBeNull();
    expect(suggestPlanForClip(info("max_25gb"), 900 * MB)).toBeNull();
  });
  it("never suggests a plan at or below the current one", () => {
    expect(suggestPlanForClip(info("pro_10gb"), 300 * MB)).toMatchObject({ planId: "max_25gb" });
  });
  it("reads a missing or invalid limit as unknown, not as unlimited", () => {
    expect(planClipLimit({ entitlements: {} }, "trainee")).toBeNull();
    expect(planClipLimit({ entitlements: { maxClipFileBytes: "x" } }, "trainee")).toBeNull();
  });
});

describe("uploadBlockedStore", () => {
  beforeEach(() => clearUploadBlocked());
  it("is on for the same user inside the window and off after it", () => {
    markUploadBlocked("u1", 1000);
    expect(isUploadBlocked("u1", 1000 + UPLOAD_BLOCKED_WINDOW_MS - 1)).toBe(true);
    expect(isUploadBlocked("u1", 1000 + UPLOAD_BLOCKED_WINDOW_MS + 1)).toBe(false);
  });
  it("never leaks to another account or a signed-out state", () => {
    markUploadBlocked("u1", 1000);
    expect(isUploadBlocked("u2", 1001)).toBe(false);
    expect(isUploadBlocked(null, 1001)).toBe(false);
  });
});
