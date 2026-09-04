/**
 * Confirms the wallet API's payment-creating calls carry an Idempotency-Key
 * header, so a retry (network blip, double-tap) can't create duplicate
 * PaymentIntents/SetupIntents server-side.
 */
import { apiClient } from "../../../api/client";
import {
  completeCardSetup,
  createCardSetupIntent,
  createTopUpIntent,
  requestWithdraw,
} from "../walletApi";

jest.mock("../../../api/client", () => ({
  apiClient: {
    post: jest.fn(),
    get: jest.fn(),
  },
}));

const mockPost = apiClient.post as jest.Mock;

function idempotencyKeyFromCall(callIndex = 0): string {
  const call = mockPost.mock.calls[callIndex];
  const config = call[call.length - 1];
  return config?.headers?.["Idempotency-Key"];
}

describe("walletApi idempotency headers", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it("createCardSetupIntent sends a fresh Idempotency-Key each call", async () => {
    mockPost.mockResolvedValue({
      data: { data: { clientSecret: "cs_1", setupIntentId: "seti_1" } },
    });

    await createCardSetupIntent();
    await createCardSetupIntent();

    expect(mockPost).toHaveBeenCalledTimes(2);
    const first = idempotencyKeyFromCall(0);
    const second = idempotencyKeyFromCall(1);
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
  });

  it("completeCardSetup sends the same Idempotency-Key for the same setupIntentId", async () => {
    mockPost.mockResolvedValue({ data: { data: { id: "pm_1" } } });

    await completeCardSetup("seti_1");
    await completeCardSetup("seti_1");

    expect(idempotencyKeyFromCall(0)).toBe(idempotencyKeyFromCall(1));
    expect(idempotencyKeyFromCall(0)).toContain("seti_1");
  });

  it("completeCardSetup uses a different key for a different setupIntentId", async () => {
    mockPost.mockResolvedValue({ data: { data: { id: "pm_1" } } });

    await completeCardSetup("seti_1");
    await completeCardSetup("seti_2");

    expect(idempotencyKeyFromCall(0)).not.toBe(idempotencyKeyFromCall(1));
  });

  it("createTopUpIntent sends an Idempotency-Key", async () => {
    mockPost.mockResolvedValue({ data: { data: { topupId: "t1", client_secret: "cs_2" } } });

    await createTopUpIntent(1000);

    expect(idempotencyKeyFromCall(0)).toBeTruthy();
  });

  it("requestWithdraw sends an Idempotency-Key", async () => {
    mockPost.mockResolvedValue({ data: { requestId: "w1" } });

    await requestWithdraw(500, "bank");

    expect(idempotencyKeyFromCall(0)).toBeTruthy();
  });
});
