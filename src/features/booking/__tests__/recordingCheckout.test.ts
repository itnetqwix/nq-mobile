import { recordingCheckoutKind, lockerLedgerTitle } from "../recordingCheckout";

describe("recordingCheckout", () => {
  it("gates only on trainee Plus (peer plan ignored)", () => {
    expect(
      recordingCheckoutKind({ traineeEnabled: false, trainerEnabled: true })
    ).toBe("trainee_free");
    expect(
      recordingCheckoutKind({ traineeEnabled: true, trainerEnabled: false })
    ).toBe("both_ok");
    expect(
      recordingCheckoutKind({ traineeEnabled: true, trainerEnabled: true })
    ).toBe("both_ok");
  });

  it("titles locker ledger rows with plan label", () => {
    expect(
      lockerLedgerTitle({ plan_label: "Plus", plan_id: "plus_5gb", interval: "monthly" })
    ).toBe("Locker & recording · Plus (monthly)");
  });
});
