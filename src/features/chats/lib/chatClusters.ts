export type ClusterInput = {
  /** Who sent it; system/centered cards pass `null` and always stand alone. */
  senderKey: string | null;
  createdAt: string;
};

export type ClusterFlags = { first: boolean; last: boolean };

const CLUSTER_GAP_MS = 5 * 60 * 1000;

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Marks the first/last bubble of each run of consecutive messages from the same sender
 * (same day, less than 5 min apart). Drives tight spacing, sender-name-once and the
 * bubble "tail" only on the last bubble of a run. Input must be in ascending time order.
 */
export function computeClusterFlags(rows: readonly ClusterInput[]): ClusterFlags[] {
  const joins = (a: ClusterInput, b: ClusterInput): boolean => {
    if (a.senderKey == null || b.senderKey == null) return false;
    if (a.senderKey !== b.senderKey) return false;
    const gap = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (!Number.isFinite(gap) || gap > CLUSTER_GAP_MS || gap < 0) return false;
    return dayKey(a.createdAt) === dayKey(b.createdAt);
  };
  return rows.map((row, i) => ({
    first: i === 0 || !joins(rows[i - 1], row),
    last: i === rows.length - 1 || !joins(row, rows[i + 1]),
  }));
}
