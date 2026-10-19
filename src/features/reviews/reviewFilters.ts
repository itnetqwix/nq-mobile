/** Pure filter/sort helpers for the trainer Reviews screen. */

export type ReviewFilter = "all" | "needsReply" | "positive" | "critical";

type FilterableReview = {
  sessionRating: number;
  title?: string;
  remarks?: string;
  replies: Array<{ authorRole: "trainer" | "trainee" }>;
};

/** A written review the trainer has not answered yet (star-only ratings need no reply). */
export function needsReply(r: FilterableReview): boolean {
  const written = Boolean(r.title?.trim() || r.remarks?.trim());
  return written && !r.replies.some((m) => m.authorRole === "trainer");
}

const star = (r: FilterableReview) => Math.min(5, Math.max(1, Math.round(r.sessionRating)));

export function matchesReviewFilter(r: FilterableReview, filter: ReviewFilter): boolean {
  switch (filter) {
    case "needsReply":
      return needsReply(r);
    case "positive":
      return star(r) >= 4;
    case "critical":
      return star(r) <= 3;
    default:
      return true;
  }
}

/** Applies the tab filter and an optional exact-star filter (from tapping the distribution bars). */
export function applyReviewFilters<T extends FilterableReview>(
  reviews: readonly T[],
  filter: ReviewFilter,
  starFilter: number | null
): T[] {
  return reviews.filter(
    (r) => matchesReviewFilter(r, filter) && (starFilter == null || star(r) === starFilter)
  );
}

export function reviewFilterCounts(reviews: readonly FilterableReview[]): Record<ReviewFilter, number> {
  return {
    all: reviews.length,
    needsReply: reviews.filter(needsReply).length,
    positive: reviews.filter((r) => matchesReviewFilter(r, "positive")).length,
    critical: reviews.filter((r) => matchesReviewFilter(r, "critical")).length,
  };
}
