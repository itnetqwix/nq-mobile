// Pure helpers (jest-safe: no api client / expo imports).

/** Game plan card payload the server puts in `message.meta` (see gamePlanNotifyHandler). */
export type GamePlanChatMeta = {
  kind: "game_plan";
  sessionId: string;
  title?: string;
  url?: string;
  version?: number;
  updated?: boolean;
};

export function isGamePlanMeta(meta: unknown): meta is GamePlanChatMeta {
  const m = meta as { kind?: unknown; sessionId?: unknown } | null | undefined;
  return !!m && m.kind === "game_plan" && typeof m.sessionId === "string" && m.sessionId.length > 0;
}
