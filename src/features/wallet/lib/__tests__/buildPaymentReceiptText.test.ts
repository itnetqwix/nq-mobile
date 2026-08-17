import { buildPaymentReceiptText } from "../buildPaymentReceiptText";

const fmt = (n: number, opts?: { currency?: string }) =>
  `$${n.toFixed(2)}${opts?.currency ? ` ${opts.currency}` : ""}`;

describe("buildPaymentReceiptText", () => {
  it("builds trainee charge receipt with fee lines", () => {
    const text = buildPaymentReceiptText(
      {
        role: "trainee",
        currency: "USD",
        transactionId: "txn_123",
        status: "completed",
        paymentMethod: "Wallet",
        traineeBreakdown: {
          sessionSubtotalMinor: 5000,
          surgeMinor: 500,
          traineePlatformFeeMinor: 300,
          processingFeeMinor: 0,
          taxMinor: 0,
          chargeTotalMinor: 5800,
        },
      },
      fmt
    );

    expect(text).toContain("NetQwix payment receipt");
    expect(text).toContain("Transaction: txn_123");
    expect(text).toContain("Session price:");
    expect(text).toContain("Peak pricing:");
    expect(text).toContain("Total paid:");
  });

  it("builds trainer earnings receipt with commission and net", () => {
    const text = buildPaymentReceiptText(
      {
        role: "trainer",
        transactionId: "txn_456",
        trainerBreakdown: {
          sessionSubtotalCents: 5000,
          surgeCents: 500,
          commissionCents: 750,
          trainerPlatformFeeCents: 200,
          trainerNetCents: 4550,
        },
      },
      fmt
    );

    expect(text).toContain("Your earnings");
    expect(text).toContain("Session gross:");
    expect(text).toContain("Commission:");
    expect(text).toContain("You earn:");
    expect(text).not.toContain("Platform fee:");
  });

  it("lists multiple payment legs when holds are present", () => {
    const text = buildPaymentReceiptText(
      {
        role: "trainee",
        holds: [
          { kind: "booking", chargeTotalMinor: 5000, status: "held" },
          { kind: "extension", chargeTotalMinor: 1500, status: "released" },
        ],
      },
      fmt
    );

    expect(text).toContain("Payment legs");
    expect(text).toContain("Lesson:");
    expect(text).toContain("Extension 2:");
  });
});
