import { mergeOutgoingStatus } from "./chatDeliveryState";
import type { ChatMessage } from "./chatMessageModel";

type Incoming = Partial<ChatMessage> & {
  _id: string;
  clientMessageId?: string | null;
  deletedForAll?: boolean;
};

/**
 * Insert-or-update one message in a chronologically ordered list.
 *
 * - Matches an existing row by server `_id`, or by the optimistic `clientMessageId`
 *   (the temp bubble becomes the real message in place; no flicker, no duplicate).
 * - Delivery status only moves forward, so a late "delivered" can't undo "read".
 * - A message deleted for everyone is removed.
 * - Rows that arrive out of order (reconnect backlog) are placed by `createdAt`.
 */
export function upsertMessage(list: readonly ChatMessage[], incoming: Incoming): ChatMessage[] {
  if (incoming.deletedForAll) return list.filter((m) => m._id !== incoming._id);

  const idx = list.findIndex(
    (m) =>
      m._id === incoming._id ||
      (!!incoming.clientMessageId && m._id === incoming.clientMessageId)
  );

  if (idx >= 0) {
    const prev = list[idx];
    const merged: ChatMessage = {
      ...prev,
      ...(incoming as ChatMessage),
      pending: false,
      status:
        incoming.status || prev.status
          ? mergeOutgoingStatus(prev.status === "sending" ? "sent" : prev.status, (incoming.status ?? "sent") as any)
          : undefined,
      _local: undefined,
    };
    const next = list.slice();
    next[idx] = merged;
    return next;
  }

  const row = { ...(incoming as ChatMessage), pending: false };
  const last = list[list.length - 1];
  if (!last || Date.parse(row.createdAt) >= Date.parse(last.createdAt) || Number.isNaN(Date.parse(row.createdAt))) {
    return [...list, row];
  }
  const at = list.findIndex((m) => Date.parse(m.createdAt) > Date.parse(row.createdAt));
  const next = list.slice();
  next.splice(at < 0 ? next.length : at, 0, row);
  return next;
}
