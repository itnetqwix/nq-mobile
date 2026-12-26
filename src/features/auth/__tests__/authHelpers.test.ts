/** F15 (code cells truncate paste and autofill), F14 (profile setup flashes for pending experts). */
import { applyCodeInput } from "../lib/codeInput";
import { resolveTrainerGate } from "../../verification/softGate/resolveTrainerGate";

const empty = ["", "", "", "", "", ""];

describe("magic-link code cells", () => {
  it("moves on after one digit", () => {
    expect(applyCodeInput(empty, 0, "4")).toEqual({
      digits: ["4", "", "", "", "", ""],
      focus: 1,
    });
  });

  it("spreads a pasted or autofilled code over all cells", () => {
    expect(applyCodeInput(empty, 0, "123456").digits).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(applyCodeInput(empty, 3, "123 456").digits).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("replaces a filled cell when another digit is typed into it", () => {
    const filled = ["1", "2", "", "", "", ""];
    expect(applyCodeInput(filled, 1, "27").digits).toEqual(["1", "7", "", "", "", ""]);
    expect(applyCodeInput(filled, 1, "72").digits).toEqual(["1", "7", "", "", "", ""]);
    expect(applyCodeInput(filled, 1, "22").digits).toEqual(["1", "2", "", "", "", ""]);
  });

  it("clears on delete", () => {
    expect(applyCodeInput(["1", "2", "", "", "", ""], 1, "").digits[1]).toBe("");
  });
});

describe("expert gate while approval status is loading", () => {
  const base = {
    softGateLoading: false,
    softGate: false,
    needsProfileSetup: false,
    verificationRequired: false,
  };

  it("waits instead of showing profile setup or the wizard", () => {
    expect(resolveTrainerGate({ ...base, softGateLoading: true, needsProfileSetup: true })).toBe(
      "wait"
    );
    expect(
      resolveTrainerGate({ ...base, softGateLoading: true, verificationRequired: true })
    ).toBe("wait");
  });

  it("does not wait when neither screen would show", () => {
    expect(resolveTrainerGate({ ...base, softGateLoading: true })).toBe("app");
  });

  it("keeps the existing order once loaded", () => {
    expect(resolveTrainerGate({ ...base, softGate: true, needsProfileSetup: true })).toBe("app");
    expect(
      resolveTrainerGate({ ...base, needsProfileSetup: true, verificationRequired: true })
    ).toBe("profileSetup");
    expect(resolveTrainerGate({ ...base, verificationRequired: true })).toBe("wizard");
  });

  it("opens the wizard when a held-back expert taps 'Start verification'", () => {
    expect(resolveTrainerGate({ ...base, softGate: true, startRequested: true })).toBe("wizard");
  });
});
