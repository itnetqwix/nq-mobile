/**
 * toolsPack rank helpers — Practice Session requires standard+.
 * Mirror of web lib/locker/toolsPack.ts
 */
export type ToolsPackId = "basic" | "standard" | "pro" | "max";

const RANK: Record<ToolsPackId, number> = {
  basic: 0,
  standard: 1,
  pro: 2,
  max: 3,
};

export function asToolsPackId(raw: unknown): ToolsPackId {
  const s = String(raw || "basic").toLowerCase();
  if (s === "standard" || s === "pro" || s === "max") return s;
  return "basic";
}

export function toolsPackRank(pack: unknown): number {
  return RANK[asToolsPackId(pack)] ?? 0;
}

export function toolsPackAtLeast(pack: unknown, min: ToolsPackId): boolean {
  return toolsPackRank(pack) >= RANK[min];
}

export function canAccessPracticeTools(pack: unknown): boolean {
  return toolsPackAtLeast(pack, "standard");
}
