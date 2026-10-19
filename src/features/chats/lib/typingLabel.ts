export type TypingLabels = {
  /** 1:1 chat, or a group where nobody's name is known. */
  generic: string;
  one: (name: string) => string;
  two: (a: string, b: string) => string;
  many: (count: number) => string;
};

/**
 * Header text for who is typing. Groups name people ("Sam and Alex are typing…") instead of a
 * bare "typing…" that doesn't say who; three or more collapse to a count.
 */
export function formatTypingLabel(names: readonly string[], ids: number, labels: TypingLabels): string {
  const known = names.filter(Boolean).map((n) => n.trim().split(/\s+/)[0]!);
  if (ids <= 0) return "";
  if (known.length === 0) return labels.generic;
  if (ids === 1) return labels.one(known[0]!);
  if (ids === 2 && known.length >= 2) return labels.two(known[0]!, known[1]!);
  return labels.many(ids);
}
