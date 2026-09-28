/** Whether the current viewer has submitted ratings for this booking. */
export function hasViewerRated(session: any, isTrainer: boolean): boolean {
  const ratings = session?.ratings;
  if (!ratings || typeof ratings !== "object") return false;

  // `!= null` like the backend — a 0-star review still counts as submitted.
  const block = isTrainer ? ratings.trainer : ratings.trainee;
  return !!block && (block.sessionRating != null || block.audioVideoRating != null);
}

/**
 * Optimistic `ratings` merge so locker / completed lists stop offering a review
 * before the next network refetch (MMKV persist can otherwise rehydrate unrated rows).
 */
export function optimisticViewerRatingsPatch(
  session: Record<string, unknown> | null | undefined,
  isTrainer: boolean
): { ratings: Record<string, unknown> } {
  const existing =
    session?.ratings && typeof session.ratings === "object"
      ? (session.ratings as Record<string, unknown>)
      : {};
  const slot = isTrainer ? "trainer" : "trainee";
  const prior =
    existing[slot] && typeof existing[slot] === "object"
      ? (existing[slot] as Record<string, unknown>)
      : {};
  return {
    ratings: {
      ...existing,
      [slot]: {
        ...prior,
        // Truthy placeholders — hasViewerRated only checks presence.
        sessionRating: prior.sessionRating || 1,
        audioVideoRating: prior.audioVideoRating || 1,
      },
    },
  };
}

export function getViewerRatingSummary(session: any, isTrainer: boolean): string | null {
  const ratings = session?.ratings;
  if (!ratings) return null;
  const block = isTrainer ? ratings.trainer : ratings.trainee;
  if (!block?.sessionRating) return null;
  const av = block.audioVideoRating ? ` · A/V ${block.audioVideoRating}/5` : "";
  return `Session ${block.sessionRating}/5${av}`;
}
