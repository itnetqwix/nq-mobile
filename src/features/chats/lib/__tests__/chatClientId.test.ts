jest.mock("expo-crypto", () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});
import { newClientMessageId } from "../chatClientId";

describe("newClientMessageId", () => {
  it("is unique even for sends in the same millisecond", () => {
    const ids = new Set(Array.from({ length: 50 }, () => newClientMessageId()));
    expect(ids.size).toBe(50);
  });
  it("keeps the temp_ prefix", () => {
    expect(newClientMessageId().startsWith("temp_")).toBe(true);
  });
});
