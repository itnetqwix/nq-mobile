import type { Reaction } from "../api/chatActionsApi";

export type SenderRef = string | { _id?: string; fullname?: string; profile_picture?: string };

export type ChatMessage = {
  _id: string;
  senderId: SenderRef;
  receiverId: string;
  content: string;
  type: string;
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
};
