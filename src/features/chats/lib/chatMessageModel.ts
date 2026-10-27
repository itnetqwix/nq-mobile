import type { Reaction } from "../api/chatActionsApi";

export type SenderRef = string | { _id?: string; fullname?: string; profile_picture?: string };

export type ChatMessage = {
  _id: string;
  senderId: SenderRef;
  receiverId: string;
  content: string;
  type: string;
  conversationId?: string;
  mediaUrl?: string | null;
  status?: "sent" | "delivered" | "read" | "sending" | "failed";
  pending?: boolean;
  createdAt: string;
  replyToMessageId?: string | null;
  editedAt?: string | null;
  reactions?: Reaction[];
  forwardedFromMessageId?: string | null;
  transcript?: string | null;
  transcriptStatus?: string | null;
  /**
   * Typed payload. Voice/media: `durationMs`, `waveform`, `fileName`, `mimeType`.
   * Server system cards: `kind: "game_plan"` (see `GamePlanChatMeta`).
   */
  meta?: Record<string, unknown> | null;
  /**
   * Client-only: the local file behind an optimistic/failed media bubble, so retry can
   * re-upload it. Never sent to or returned by the server.
   */
  _local?: { fileUri: string; fileName: string; mimeType: string } | null;
};
