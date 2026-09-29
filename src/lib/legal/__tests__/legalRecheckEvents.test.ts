import { emitLegalRecheck, onLegalRecheck } from "../legalRecheckEvents";

describe("legalRecheckEvents", () => {
  it("delivers pending slugs until unsubscribed", () => {
    const listener = jest.fn();
    const off = onLegalRecheck(listener);
    emitLegalRecheck(["cancellation", "refund"]);
    expect(listener).toHaveBeenCalledWith(["cancellation", "refund"]);

    off();
    emitLegalRecheck(["terms"]);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
