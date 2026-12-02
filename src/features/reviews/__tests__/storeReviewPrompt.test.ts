jest.mock("react-native", () => ({ Linking: { openURL: jest.fn() }, Platform: { OS: "ios" } }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock("expo-store-review", () => ({ hasAction: jest.fn(), requestReview: jest.fn() }));
jest.mock("../../../api/client", () => ({ apiClient: { get: jest.fn() } }));
jest.mock("../../../lib/analytics", () => ({ track: jest.fn() }));

import {
  COOLDOWN_DAYS,
  isEligibleForStorePrompt,
  isPositiveRating,
  mergeServerState,
  SNOOZE_DAYS,
  MAX_LIFETIME_PROMPTS,
  type StoreReviewState,
} from "../storeReviewPrompt";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const base: StoreReviewState = {
  positiveRatings: 2,
  prompts: 0,
  lastPromptAt: null,
  snoozedUntil: null,
  lastPromptVersion: null,
};

describe("isEligibleForStorePrompt", () => {
  it("needs at least 2 positive ratings", () => {
    expect(isEligibleForStorePrompt({ ...base, positiveRatings: 1 }, NOW, "1.0.0")).toBe(false);
    expect(isEligibleForStorePrompt(base, NOW, "1.0.0")).toBe(true);
  });

  it("respects the snooze window", () => {
    const s = { ...base, snoozedUntil: NOW + DAY };
    expect(isEligibleForStorePrompt(s, NOW, "1.0.0")).toBe(false);
    expect(isEligibleForStorePrompt(s, NOW + 2 * DAY, "1.0.0")).toBe(true);
  });

  it("enforces the cooldown after a prompt", () => {
    const s = { ...base, prompts: 1, lastPromptAt: NOW - (COOLDOWN_DAYS - 1) * DAY };
    expect(isEligibleForStorePrompt(s, NOW, "2.0.0")).toBe(false);
    expect(
      isEligibleForStorePrompt({ ...s, lastPromptAt: NOW - (COOLDOWN_DAYS + 1) * DAY }, NOW, "2.0.0")
    ).toBe(true);
  });

  it("caps lifetime prompts", () => {
    expect(isEligibleForStorePrompt({ ...base, prompts: MAX_LIFETIME_PROMPTS }, NOW, "1.0.0")).toBe(
      false
    );
  });

  it("does not re-ask on the same app version", () => {
    const s = { ...base, prompts: 1, lastPromptAt: NOW - 400 * DAY, lastPromptVersion: "1.0.0" };
    expect(isEligibleForStorePrompt(s, NOW, "1.0.0")).toBe(false);
    expect(isEligibleForStorePrompt(s, NOW, "1.1.0")).toBe(true);
  });
});

describe("mergeServerState", () => {
  it("keeps local state when the server is unreachable", () => {
    expect(mergeServerState(base, null)).toEqual(base);
  });

  it("blocks after a reinstall when the server remembers a recent prompt", () => {
    const merged = mergeServerState(base, { prompts: 1, lastPromptAt: NOW - 10 * DAY, lastSnoozedAt: null });
    expect(isEligibleForStorePrompt(merged, NOW, "9.9.9")).toBe(false);
  });

  it("honours a server-side snooze", () => {
    const merged = mergeServerState(base, { prompts: 0, lastPromptAt: null, lastSnoozedAt: NOW - DAY });
    expect(merged.snoozedUntil).toBe(NOW - DAY + SNOOZE_DAYS * DAY);
    expect(isEligibleForStorePrompt(merged, NOW, "1.0.0")).toBe(false);
  });
});

describe("isPositiveRating", () => {
  it("needs every score to be 4 stars or more", () => {
    expect(isPositiveRating({ session: 5, audio: 4, recommend: 5 })).toBe(true);
    expect(isPositiveRating({ session: 5, audio: 3, recommend: 5 })).toBe(false);
  });
  it("treats a 5-star lesson with a low recommend score as mixed, not happy", () => {
    expect(isPositiveRating({ session: 5, audio: 5, recommend: 2 })).toBe(false);
  });
  it("rejects missing or invalid scores", () => {
    expect(isPositiveRating({ session: 5, audio: 5, recommend: 0 })).toBe(false);
    expect(isPositiveRating({ session: NaN, audio: 5, recommend: 5 })).toBe(false);
  });
});
