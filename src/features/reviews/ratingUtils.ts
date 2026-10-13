/** Pure helpers shared by the review-writing and review-reading UIs. */

export const RATING_LABELS: Record<number, { key: string; defaultValue: string }> = {
  1: { key: "reviews.label1", defaultValue: "Poor" },
  2: { key: "reviews.label2", defaultValue: "Fair" },
  3: { key: "reviews.label3", defaultValue: "Good" },
  4: { key: "reviews.label4", defaultValue: "Great" },
  5: { key: "reviews.label5", defaultValue: "Excellent" },
};

/** Label for a 0–5 rating (rounded up so 4.5 reads "Excellent"); `null` when unrated. */
export function ratingLabel(value: number): { key: string; defaultValue: string } | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  return RATING_LABELS[Math.min(5, Math.max(1, Math.ceil(value)))] ?? null;
}

/** Count of reviews per whole-star bucket, index 0 = 5★ … index 4 = 1★. */
export function ratingDistribution(ratings: number[]): number[] {
  const buckets = [0, 0, 0, 0, 0];
  for (const r of ratings) {
    if (!Number.isFinite(r) || r <= 0) continue;
    const star = Math.min(5, Math.max(1, Math.round(r)));
    buckets[5 - star] += 1;
  }
  return buckets;
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** "Today", "3 days ago", "2 weeks ago", "Mar 4, 2026" — empty string for bad input. */
export function relativeDate(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const w = Math.floor(days / 7);
    return w === 1 ? "1 week ago" : `${w} weeks ago`;
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
