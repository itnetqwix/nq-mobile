import {
  billExtensionsFromDetail,
  formatExtensionBreakdownLine,
  holdLegsWithMinutes,
  sessionBillChargeTotal,
} from "../extensionHistory";

describe("extensionHistory", () => {
  const row = {
    extension_index: 0,
    minutes: 10,
    status: "applied",
    charge_total_minor: 2750,
    trainer_net_minor: 2112,
    funding_source: "card",
    applied_at: "2026-08-20T10:00:00.000Z",
  };

  it("labels trainee gross vs trainer net", () => {
    expect(formatExtensionBreakdownLine(row, false)).toMatch(/10 min · paid \$27\.50 · card · applied/);
    expect(formatExtensionBreakdownLine(row, true)).toMatch(/10 min · earned \$21\.12 · card · applied/);
  });

  it("maps breakdown amounts into bill rows", () => {
    const billed = billExtensionsFromDetail([row], [{ minutes: 10, amount: 10, status: "applied" }], false);
    expect(billed[0]).toEqual({ minutes: 10, amount: 27.5, status: "applied" });
  });

  it("uses payment_summary total so extensions are not dropped", () => {
    expect(
      sessionBillChargeTotal({
        displayAmountTrainee: 112.27,
        primaryEscrowChargeDollars: 80,
        extensionCount: 1,
      })
    ).toBe(112.27);
    expect(
      sessionBillChargeTotal({
        displayAmountTrainee: null,
        primaryEscrowChargeDollars: 80,
        extensionCount: 1,
      })
    ).toBeNull();
    expect(
      sessionBillChargeTotal({
        displayAmountTrainee: null,
        primaryEscrowChargeDollars: 80,
        extensionCount: 0,
      })
    ).toBe(80);
  });

  it("attaches extension minutes onto escrow hold legs", () => {
    const legs = holdLegsWithMinutes(
      [{ hold_id: "h_ext", kind: "extension", charge_total_minor: 2750, trainer_net_minor: 2112 }],
      [{ escrow_hold_id: "h_ext", minutes: 10 }]
    );
    expect(legs?.[0]).toMatchObject({
      kind: "extension",
      chargeTotalMinor: 2750,
      trainerNetMinor: 2112,
      minutes: 10,
    });
  });
});
