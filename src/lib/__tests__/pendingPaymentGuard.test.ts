import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  clearPendingPayment,
  stashPendingPayment,
  takeStalePendingPayments,
} from "../pendingPaymentGuard";

describe("pendingPaymentGuard", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  it("does not flag a payment stashed just now (still in progress)", async () => {
    await stashPendingPayment("instant");
    expect(await takeStalePendingPayments()).toEqual([]);
  });

  it("flags a payment stashed over 2 minutes ago as stale", async () => {
    const realNow = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(realNow - 3 * 60 * 1000);
    await stashPendingPayment("scheduled");
    jest.spyOn(Date, "now").mockReturnValue(realNow);

    expect(await takeStalePendingPayments()).toEqual(["scheduled"]);
  });

  it("clears a stale entry once read, so a second check returns nothing", async () => {
    const realNow = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(realNow - 3 * 60 * 1000);
    await stashPendingPayment("storage");
    jest.spyOn(Date, "now").mockReturnValue(realNow);

    expect(await takeStalePendingPayments()).toEqual(["storage"]);
    expect(await takeStalePendingPayments()).toEqual([]);
  });

  it("drops an entry older than the 30-minute TTL without flagging it", async () => {
    const realNow = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(realNow - 31 * 60 * 1000);
    await stashPendingPayment("instant");
    jest.spyOn(Date, "now").mockReturnValue(realNow);

    expect(await takeStalePendingPayments()).toEqual([]);
  });

  it("clearPendingPayment removes the entry so it is never flagged", async () => {
    const realNow = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(realNow - 3 * 60 * 1000);
    await stashPendingPayment("instant");
    await clearPendingPayment("instant");
    jest.spyOn(Date, "now").mockReturnValue(realNow);

    expect(await takeStalePendingPayments()).toEqual([]);
  });

  it("flags multiple stale kinds together", async () => {
    const realNow = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(realNow - 3 * 60 * 1000);
    await stashPendingPayment("instant");
    await stashPendingPayment("storage");
    jest.spyOn(Date, "now").mockReturnValue(realNow);

    const stale = await takeStalePendingPayments();
    expect(stale.sort()).toEqual(["instant", "storage"]);
  });
});
