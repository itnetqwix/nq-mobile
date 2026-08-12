/**
 * Parse socket `userStatus` / `onlineUser` payloads into presence updates.
 * Keep in sync with netqwix_frontend_v2 `lib/presence/ingestPresencePayload.ts`.
 */
export type PresencePayload = {
  userId?: unknown;
  status?: unknown;
  user?: unknown;
};

export type PresenceParseResult =
  | { mode: "noop" }
  | { mode: "snapshot"; ids: string[] }
  | { mode: "delta"; userId: string; online: boolean };

function asId(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export function idsFromPresencePayload(
  data: PresencePayload | null | undefined
): PresenceParseResult {
  if (!data || typeof data !== "object") return { mode: "noop" };

  // Prefer delta when userId is present — process-local `user` snapshots used to
  // replace the whole list and wipe trainers connected to other API instances.
  const userId = asId(data.userId);
  if (userId) {
    const status =
      typeof data.status === "string" ? data.status.toLowerCase() : "";
    return {
      mode: "delta",
      userId,
      online: status === "online" || status === "",
    };
  }

  if (data.user && typeof data.user === "object" && !Array.isArray(data.user)) {
    return {
      mode: "snapshot",
      ids: Object.keys(data.user as Record<string, unknown>).map(String),
    };
  }

  return { mode: "noop" };
}

export function applyPresenceToIds(
  current: readonly string[],
  parsed: PresenceParseResult
): string[] {
  if (parsed.mode === "snapshot") {
    return [...new Set(parsed.ids.map(String))];
  }
  if (parsed.mode === "delta") {
    const next = new Set(current.map(String));
    if (parsed.online) next.add(parsed.userId);
    else next.delete(parsed.userId);
    return [...next];
  }
  return [...current];
}

export function presenceChangedUserId(
  data: PresencePayload | null | undefined
): string | undefined {
  return asId(data?.userId);
}

/** Whether a cached online-users row matches this user id. */
export function onlineListHasUserId(
  rows: unknown,
  userId: string
): boolean {
  if (!Array.isArray(rows)) return false;
  const id = String(userId);
  return rows.some((row) => {
    if (!row || typeof row !== "object") return false;
    const r = row as Record<string, unknown>;
    const info =
      r.trainer_info && typeof r.trainer_info === "object"
        ? (r.trainer_info as Record<string, unknown>)
        : null;
    const rowId = String(
      r._id ?? r.id ?? r.trainer_id ?? info?._id ?? info?.id ?? ""
    );
    return rowId === id;
  });
}
