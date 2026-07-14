import {
  compareTrainersByMostLiked,
  getTrainerName,
} from "../../bookexpert/lib/trainerUtils";

/**
 * Most liked first (avg rating × √review count), then live coaches as a soft boost.
 */
export function sortTrainersForDiscover(
  rows: Array<Record<string, unknown> & { is_online?: boolean }>
): Array<Record<string, unknown> & { is_online?: boolean }> {
  return [...rows].sort((a, b) => {
    const liked = compareTrainersByMostLiked(a, b);
    if (liked !== 0) return liked;
    const liveA = a.is_online ? 1 : 0;
    const liveB = b.is_online ? 1 : 0;
    if (liveB !== liveA) return liveB - liveA;
    return getTrainerName(a).localeCompare(getTrainerName(b));
  });
}
