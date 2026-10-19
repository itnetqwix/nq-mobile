import { applyReviewFilters, needsReply, reviewFilterCounts } from "../reviewFilters";

const r = (
  sessionRating: number,
  opts: { remarks?: string; trainerReplied?: boolean; traineeReplied?: boolean } = {}
) => ({
  sessionRating,
  remarks: opts.remarks,
  replies: [
    ...(opts.trainerReplied ? [{ authorRole: "trainer" as const }] : []),
    ...(opts.traineeReplied ? [{ authorRole: "trainee" as const }] : []),
  ],
});

describe("reviewFilters", () => {
  const list = [
    r(5, { remarks: "Great" }),
    r(5, { remarks: "Great", trainerReplied: true }),
    r(4),
    r(2, { remarks: "Meh", traineeReplied: true }),
    r(3, { remarks: "  " }),
  ];

  it("flags only written, unanswered reviews as needing a reply", () => {
    expect(needsReply(list[0])).toBe(true);
    expect(needsReply(list[1])).toBe(false);
    expect(needsReply(list[2])).toBe(false); // stars only
    expect(needsReply(list[3])).toBe(true); // enthusiast replied, coach has not
    expect(needsReply(list[4])).toBe(false); // whitespace comment
  });

  it("counts each filter", () => {
    expect(reviewFilterCounts(list)).toEqual({ all: 5, needsReply: 2, positive: 3, critical: 2 });
  });

  it("combines the tab filter with an exact star filter", () => {
    expect(applyReviewFilters(list, "all", 5)).toHaveLength(2);
    expect(applyReviewFilters(list, "needsReply", 5)).toHaveLength(1);
    expect(applyReviewFilters(list, "critical", 5)).toHaveLength(0);
    expect(applyReviewFilters(list, "all", null)).toHaveLength(5);
  });
});
