import {
  idempotencyHeaders,
  newIdempotencyKey,
  stableIdempotencyKey,
} from "../idempotency";

describe("idempotency", () => {
  describe("newIdempotencyKey", () => {
    it("prefixes the key", () => {
      expect(newIdempotencyKey("book-instant")).toMatch(/^book-instant-/);
    });

    it("generates a different key on each call", () => {
      const a = newIdempotencyKey();
      const b = newIdempotencyKey();
      expect(a).not.toBe(b);
    });
  });

  describe("stableIdempotencyKey", () => {
    it("is deterministic for the same inputs", () => {
      const a = stableIdempotencyKey("create-pi", "instant", "trainer1", 1500);
      const b = stableIdempotencyKey("create-pi", "instant", "trainer1", 1500);
      expect(a).toBe(b);
    });

    it("differs when any input differs", () => {
      const base = stableIdempotencyKey("create-pi", "instant", "trainer1", 1500);
      expect(stableIdempotencyKey("create-pi", "scheduled", "trainer1", 1500)).not.toBe(base);
      expect(stableIdempotencyKey("create-pi", "instant", "trainer2", 1500)).not.toBe(base);
      expect(stableIdempotencyKey("create-pi", "instant", "trainer1", 1600)).not.toBe(base);
    });

    it("truncates to 128 characters", () => {
      const key = stableIdempotencyKey("x".repeat(200));
      expect(key.length).toBe(128);
    });
  });

  describe("idempotencyHeaders", () => {
    it("wraps the key under Idempotency-Key", () => {
      expect(idempotencyHeaders("abc")).toEqual({ "Idempotency-Key": "abc" });
    });

    it("truncates an over-long key to 128 characters", () => {
      const headers = idempotencyHeaders("y".repeat(200));
      expect(headers["Idempotency-Key"].length).toBe(128);
    });
  });
});
