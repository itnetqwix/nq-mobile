import { openShellSurface } from "../../../navigation/openShellSurface";
import { buildSettingsSearchRows, type SettingsSearchRowDeps } from "../lib/settingsSearchRows";

jest.mock("../../../navigation/openShellSurface", () => ({
  openHomeStackScreen: jest.fn(),
  openShellSurface: jest.fn(),
}));

const deps = (overrides: Partial<SettingsSearchRowDeps> = {}): SettingsSearchRowDeps => ({
  t: ((key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key) as never,
  navigation: {} as never,
  isTrainer: false,
  unlockLabel: "Face ID",
  tzDraft: "America/New_York",
  openShell: jest.fn(),
  openDashboard: jest.fn(),
  revealSection: jest.fn(),
  openTimeZone: jest.fn(),
  openFeedback: jest.fn(),
  handleDeleteAccount: jest.fn(),
  ...overrides,
});

describe("buildSettingsSearchRows", () => {
  it("gives every row a unique key", () => {
    const keys = buildSettingsSearchRows(deps()).map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("adds expert-only rows for trainers", () => {
    const trainee = buildSettingsSearchRows(deps({ isTrainer: false })).map((r) => r.key);
    const trainer = buildSettingsSearchRows(deps({ isTrainer: true })).map((r) => r.key);
    expect(trainee).not.toContain("twoFactor");
    expect(trainer).toEqual(expect.arrayContaining(["twoFactor", "schedule"]));
  });

  it("uses the current timezone as the timezone row subtitle", () => {
    const row = buildSettingsSearchRows(deps({ tzDraft: "Asia/Kolkata" })).find(
      (r) => r.key === "timezone"
    );
    expect(row?.subtitle).toBe("Asia/Kolkata");
  });

  it("opens the wallet's security screen from the wallet security result", () => {
    const rows = buildSettingsSearchRows(deps());
    rows.find((r) => r.key === "walletSecurity")?.onPress();
    expect(openShellSurface).toHaveBeenCalledWith(
      {},
      { surfaceId: "wallet", walletScreen: "WalletSecurity" }
    );
  });

  it("routes row taps to the injected actions", () => {
    const d = deps();
    const rows = buildSettingsSearchRows(d);
    rows.find((r) => r.key === "timezone")?.onPress();
    rows.find((r) => r.key === "feedback")?.onPress();
    rows.find((r) => r.key === "delete")?.onPress();
    expect(d.openTimeZone).toHaveBeenCalledTimes(1);
    expect(d.openFeedback).toHaveBeenCalledTimes(1);
    expect(d.handleDeleteAccount).toHaveBeenCalledTimes(1);
  });
});
