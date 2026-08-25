import { lockerLedgerTitle } from "../recordingCheckout";

describe("recordingCheckout", () => {
  it("titles locker ledger rows with plan label", () => {
    expect(
      lockerLedgerTitle({
        plan_label: "Plus",
        plan_id: "plus_5gb",
        interval: "monthly",
      })
    ).toBe("Locker & recording · Plus (monthly)");
  });
});
