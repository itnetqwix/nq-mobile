import type { Reaction } from "../api/chatActionsApi";

export function userReactionEmoji(
  reactions: Reaction[] | undefined,
  userId: string
): string | null {
  return reactions?.find((r) => String(r.user_id) === userId)?.emoji ?? null;
}

export function groupedReactions(
  reactions: Reaction[] | undefined
): { emoji: string; count: number }[] {
  if (!reactions?.length) return [];
  const counts = new Map<string, number>();
  for (const r of reactions) {
    counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  }
  return [...counts.entries()].map(([emoji, count]) => ({ emoji, count }));
}
