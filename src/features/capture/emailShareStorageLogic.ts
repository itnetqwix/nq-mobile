import type { EmailSharePreview } from "./emailShareStorage";

export type EmailShareRecipientType =
  | "self"
  | "existing_user"
  | "referred_user"
  | "new_invitee";

export function emailShareNeedsStorageCheck(preview: {
  recipientType: EmailShareRecipientType;
}): boolean {
  return preview.recipientType === "existing_user";
}
