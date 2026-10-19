import { formatTypingLabel, type TypingLabels } from "../typingLabel";

const labels: TypingLabels = {
  generic: "typing…",
  one: (n) => `${n} is typing…`,
  two: (a, b) => `${a} and ${b} are typing…`,
  many: (c) => `${c} people are typing…`,
};

describe("formatTypingLabel", () => {
  it("is empty when nobody is typing", () => {
    expect(formatTypingLabel([], 0, labels)).toBe("");
  });
  it("falls back to the generic label when names are unknown", () => {
    expect(formatTypingLabel([], 1, labels)).toBe("typing…");
  });
  it("names one or two people by first name", () => {
    expect(formatTypingLabel(["Sam Lee"], 1, labels)).toBe("Sam is typing…");
    expect(formatTypingLabel(["Sam Lee", "Alex Kim"], 2, labels)).toBe("Sam and Alex are typing…");
  });
  it("collapses three or more into a count", () => {
    expect(formatTypingLabel(["A", "B", "C"], 3, labels)).toBe("3 people are typing…");
  });
});
