export type InboxFilter = "all" | "unread" | "groups";

export type InboxTimeLabels = { yesterday: string };

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Inbox timestamp the way messaging apps show it: clock time today, "Yesterday",
 * weekday within the last week, then a short date (with the year once it's not this year).
 * The old "5m / 3h / 12d" counter was precise about nothing a person cares about.
 */
export function formatInboxTime(
  iso: string | undefined | null,
  now: Date = new Date(),
  labels: InboxTimeLabels = { yesterday: "Yesterday" },
  locale?: string
): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
  if (days <= 0) {
    return d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  }
  if (days === 1) return labels.yesterday;
  if (days < 7) return d.toLocaleDateString(locale, { weekday: "short" });
  return d.toLocaleDateString(
    locale,
    d.getFullYear() === now.getFullYear()
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "2-digit" }
  );
}

type ConvLike = { unreadCount?: number; isGroup?: boolean };

export function applyInboxFilter<T extends ConvLike>(items: readonly T[], filter: InboxFilter): T[] {
  if (filter === "unread") return items.filter((c) => (c.unreadCount ?? 0) > 0);
  if (filter === "groups") return items.filter((c) => !!c.isGroup);
  return [...items];
}

export function inboxCounts(items: readonly ConvLike[]): { unread: number; groups: number } {
  let unread = 0;
  let groups = 0;
  for (const c of items) {
    if ((c.unreadCount ?? 0) > 0) unread += 1;
    if (c.isGroup) groups += 1;
  }
  return { unread, groups };
}

/**
 * "You: ..." for your own last message, "Sam: ..." for someone in a group, nothing for the
 * other person in a 1:1 (the row's name already says who). `senderName` is only used for groups.
 */
export function withSenderPrefix(
  preview: string,
  opts: { isMine: boolean; isGroup: boolean; senderName?: string | null; youLabel: string }
): string {
  if (!preview) return preview;
  if (opts.isMine) return `${opts.youLabel}: ${preview}`;
  if (opts.isGroup && opts.senderName) {
    const first = opts.senderName.trim().split(/\s+/)[0];
    return first ? `${first}: ${preview}` : preview;
  }
  return preview;
}
