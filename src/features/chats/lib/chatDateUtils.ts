export type ChatMessageLike = { _id: string; createdAt?: string };

export type ChatDayLabels = { today: string; yesterday: string; earlier: string };

const DEFAULT_DAY_LABELS: ChatDayLabels = { today: "Today", yesterday: "Yesterday", earlier: "Earlier" };

/** WhatsApp-style day label: Today, Yesterday, weekday+date, or DD/MM/YYYY. */
export function formatChatDayLabel(
  iso: string | undefined,
  labels: ChatDayLabels = DEFAULT_DAY_LABELS
): string {
  if (!iso) return labels.earlier;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return labels.earlier;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round(
      (startOfToday.getTime() - startOfDay.getTime()) / (24 * 60 * 60 * 1000)
    );
    if (diffDays === 0) return labels.today;
    if (diffDays === 1) return labels.yesterday;
    const withinYear = d.getFullYear() === now.getFullYear();
    if (withinYear) {
      return d.toLocaleDateString(undefined, {
        weekday: "long",
        day: "numeric",
        month: "short",
      });
    }
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  } catch {
    return labels.earlier;
  }
}

export function sortMessagesAsc<T extends ChatMessageLike>(messages: T[]): T[] {
  return [...messages].sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return ta - tb;
  });
}

export type ChatDaySection<T extends ChatMessageLike> = {
  title: string;
  data: T[];
};

/** Ascending sections for SectionList (oldest day first). */
export function groupMessagesByDayAsc<T extends ChatMessageLike>(
  messages: T[],
  labels?: ChatDayLabels
): ChatDaySection<T>[] {
  const sorted = sortMessagesAsc(messages);
  const map = new Map<string, T[]>();
  for (const m of sorted) {
    const title = formatChatDayLabel(m.createdAt, labels);
    const bucket = map.get(title);
    if (bucket) bucket.push(m);
    else map.set(title, [m]);
  }
  return Array.from(map.entries()).map(([title, data]) => ({ title, data }));
}

export function findMessageSectionLocation<T extends ChatMessageLike>(
  sections: ChatDaySection<T>[],
  messageId: string
): { sectionIndex: number; itemIndex: number } | null {
  for (let si = 0; si < sections.length; si++) {
    const idx = sections[si]!.data.findIndex((m) => m._id === messageId);
    if (idx >= 0) return { sectionIndex: si, itemIndex: idx };
  }
  return null;
}

/** Flat FlashList index for a message id (day headers count as rows). */
export function findMessageFlatRowIndex<T extends ChatMessageLike>(
  sections: ChatDaySection<T>[],
  messageId: string
): number | null {
  let index = 0;
  for (const section of sections) {
    index += 1;
    const itemIdx = section.data.findIndex((m) => m._id === messageId);
    if (itemIdx >= 0) return index + itemIdx;
    index += section.data.length;
  }
  return null;
}
