import type { PartnerPresenceSeed } from "../hooks/useChatPartnerPresence";

/** Build presence seed for ChatRoomScreen from a conversation row + live socket set. */
export function partnerPresenceSeedFromConversation(
  conv: { participants?: unknown[] } | null | undefined,
  currentUserId: string,
  socketIsOnline: (userId: string) => boolean
): PartnerPresenceSeed | undefined {
  const participants: any[] = conv?.participants ?? [];
  const other = participants.find((p) => String(p?._id) !== String(currentUserId));
  if (!other?._id) return undefined;
  const partnerId = String(other._id);
  const lastRaw = other.lastSeen;
  const lastSeen =
    typeof lastRaw === "string" && lastRaw.trim()
      ? lastRaw.trim()
      : lastRaw
        ? new Date(lastRaw).toISOString()
        : undefined;
  return {
    isOnline: socketIsOnline(partnerId) || other.isOnline === true,
    lastSeen,
  };
}
