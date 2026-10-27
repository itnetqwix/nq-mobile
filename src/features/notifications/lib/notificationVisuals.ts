import type { IconName } from "@/components/ui";
import type { AppColors } from "../../../theme";

export type NotificationVisual = {
  icon: IconName;
  /** Icon / accent colour. */
  fg: string;
  /** Soft tile background behind the icon. */
  bg: string;
};

/**
 * Picks the icon and colour pair for a notification from its title.
 * Shared by the inbox rows and the in-app toast so both read the same way.
 */
export function notificationVisual(title: string | undefined, c: AppColors): NotificationVisual {
  const t = (title ?? "").toLowerCase();
  if (t.includes("cancel") || t.includes("reject") || t.includes("declined")) {
    return { icon: "close-circle-outline", fg: c.danger, bg: c.dangerSubtle };
  }
  if (t.includes("confirm") || t.includes("accept") || t.includes("joined")) {
    return { icon: "checkmark-circle-outline", fg: c.success, bg: c.successSubtle };
  }
  if (t.includes("minute") || t.includes("ended") || t.includes("reminder") || t.includes("warning")) {
    return { icon: "alarm-outline", fg: c.info, bg: c.infoSubtle };
  }
  if (t.includes("join")) return { icon: "person-circle-outline", fg: c.brandAccent, bg: c.brandAccentSubtle };
  if (t.includes("left")) return { icon: "exit-outline", fg: c.textMuted, bg: c.surfaceMuted };
  if (t.includes("clip")) return { icon: "videocam-outline", fg: c.accentPurple, bg: c.accentPurpleSubtle };
  if (t.includes("book") || t.includes("session")) {
    return { icon: "calendar-outline", fg: c.brandAccent, bg: c.brandAccentSubtle };
  }
  if (t.includes("message") || t.includes("chat")) {
    return { icon: "chatbubble-outline", fg: c.brandAccent, bg: c.brandAccentSubtle };
  }
  if (t.includes("payment") || t.includes("transaction")) {
    return { icon: "wallet-outline", fg: c.warning, bg: c.warningSubtle };
  }
  if (t.includes("friend")) return { icon: "person-add-outline", fg: c.brandAccent, bg: c.brandAccentSubtle };
  if (t.includes("report") || t.includes("plan")) {
    return { icon: "document-text-outline", fg: c.brandNavy, bg: c.brandSubtle };
  }
  return { icon: "notifications-outline", fg: c.brandAccent, bg: c.brandAccentSubtle };
}
