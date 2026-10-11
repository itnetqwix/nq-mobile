const TERMINAL_JOIN_CODES = new Set([
  "session_ended",
  "cancelled",
  "accept_expired",
  "join_expired",
]);

export function isTerminalJoinCode(code: string | null | undefined): boolean {
  return TERMINAL_JOIN_CODES.has(String(code ?? ""));
}
