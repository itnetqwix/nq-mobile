const store = new Map<string, string>();
jest.mock("../../../lib/storage/mmkvHotStorage", () => ({
  hydrateHotStorageFallback: jest.fn(() => Promise.resolve()),
  mmkvHotStorage: {
    getString: (k: string) => store.get(k),
    set: (k: string, v: string) => void store.set(k, v),
    delete: (k: string) => void store.delete(k),
  },
}));

import {
  AiConsentRequiredError,
  assertAiConsent,
  ensureAiConsent,
  grantAiConsent,
  hasAiConsent,
  registerAiConsentPresenter,
  revokeAiConsent,
  setAiConsentUser,
} from "../aiConsent";

describe("AI third-party consent (App Store 5.1.2(i))", () => {
  beforeEach(() => {
    store.clear();
    registerAiConsentPresenter(null);
    setAiConsentUser("user-a");
  });

  it("starts without consent and blocks outbound AI calls", () => {
    expect(hasAiConsent()).toBe(false);
    expect(() => assertAiConsent()).toThrow(AiConsentRequiredError);
  });

  it("allows calls after the user grants, and blocks again after revoking", () => {
    grantAiConsent();
    expect(hasAiConsent()).toBe(true);
    expect(() => assertAiConsent()).not.toThrow();
    revokeAiConsent();
    expect(hasAiConsent()).toBe(false);
  });

  it("does not carry consent over to a different signed-in user", () => {
    grantAiConsent();
    setAiConsentUser("user-b");
    expect(hasAiConsent()).toBe(false);
    setAiConsentUser("user-a");
    expect(hasAiConsent()).toBe(true);
  });

  it("never grants while signed out", () => {
    setAiConsentUser(null);
    grantAiConsent();
    expect(hasAiConsent()).toBe(false);
  });

  it("ensureAiConsent resolves false when declined or when no prompt is mounted", async () => {
    expect(await ensureAiConsent()).toBe(false);
    registerAiConsentPresenter(() => Promise.resolve(false));
    expect(await ensureAiConsent()).toBe(false);
    expect(hasAiConsent()).toBe(false);
  });

  it("ensureAiConsent resolves true without prompting when already consented", async () => {
    grantAiConsent();
    const presenter = jest.fn(() => Promise.resolve(false));
    registerAiConsentPresenter(presenter);
    expect(await ensureAiConsent()).toBe(true);
    expect(presenter).not.toHaveBeenCalled();
  });

  it("concurrent callers share a single prompt", async () => {
    let resolve!: (ok: boolean) => void;
    const presenter = jest.fn(
      () =>
        new Promise<boolean>((r) => {
          resolve = (ok) => {
            if (ok) grantAiConsent();
            r(ok);
          };
        })
    );
    registerAiConsentPresenter(presenter);
    const a = ensureAiConsent();
    const b = ensureAiConsent();
    await Promise.resolve();
    await Promise.resolve();
    resolve(true);
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    expect(presenter).toHaveBeenCalledTimes(1);
  });
});
