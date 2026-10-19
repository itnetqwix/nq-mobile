import type { TFunction } from "i18next";
import { isEncryptedChatContent } from "../crypto/chatEncryption";

/** `lastMessage` is a string from the API; older payloads wrapped it as `{ content }`. */
export function rawLastMessage(conversation: any): string {
  const lm = conversation?.lastMessage ?? conversation?.last_message;
  if (typeof lm === "string") return lm;
  return String(lm?.content ?? "");
}

/** Inbox preview line: media placeholders get words, E2E ciphertext is never shown raw. */
export function formatLastMessagePreview(raw: string, t: TFunction): string {
  const s = String(raw ?? "").trim();
  if (s === "[video]" || s === "[clip]") return t("chats.video");
  if (s === "[image]") return t("chats.photo");
  if (s === "[voice]") return t("chats.voiceMessage");
  // The stored preview of an E2E 1:1 chat is `NQENC1:...` (the server now keeps only the
  // marker). This list has no key to decrypt; only the open room does.
  if (isEncryptedChatContent(s)) return t("chats.encryptedMessagePreview");
  return s;
}
