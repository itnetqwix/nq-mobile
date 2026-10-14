type Row = { _id: string; createdAt: string };

/**
 * Merge a freshly fetched "latest page" into the already-loaded history.
 *
 * Refetches (socket nudge, polling, app focus) only return the newest page. Replacing the
 * cache with it threw away every older page the user had scrolled back through and reset
 * pagination. Here the fresh page wins for everything inside its time window (so edits and
 * deletes still propagate) and older, previously loaded rows are kept.
 *
 * When the fresh page is shorter than `pageSize` it already covers the whole conversation,
 * so it replaces the cache outright.
 */
export function mergeLatestMessagePage<T extends Row>(
  previous: readonly T[] | undefined,
  fresh: readonly T[],
  pageSize: number
): T[] {
  if (!previous?.length || fresh.length < pageSize) return [...fresh];
  const floor = Math.min(...fresh.map((m) => Date.parse(m.createdAt)));
  if (!Number.isFinite(floor)) return [...fresh];
  const freshIds = new Set(fresh.map((m) => m._id));
  const older = previous.filter(
    (m) => !freshIds.has(m._id) && Date.parse(m.createdAt) < floor
  );
  return [...older, ...fresh];
}
