/**
 * The API refuses storage and plan limits with English sentences, most of them ending in "Upgrade…".
 * iOS store builds must not show those (Apple 3.1.1), so they get a neutral, translated fact instead.
 *
 * The API sends no error code for these limits, only HTTP 400/402/403 (which it also uses for wallet
 * balance and permissions), so the limit is recognised by what the sentence is about. The last row is
 * the safety net for new wording: anything that still talks about upgrading.
 */
import i18next from "i18next";
import { Platform } from "react-native";
import { canMentionPlanUpgrade } from "../../config/storePolicy";

const PAID_PLAN = String.raw`(?:requires?|needs?)\b.*\b(?:Plus|Pro|Max)\b`;

/** First match wins. */
const REFUSALS: Array<[RegExp, string]> = [
  [/storage (quota|limit)|locker (is )?full|used (all )?their storage/i, "locker.limit.storage"],
  [/download quality/i, "locker.limit.downloadQuality"],
  [new RegExp(`^download.*${PAID_PLAN}`, "i"), "locker.viewer.downloadNotIncluded"],
  [new RegExp(`^(sharing|public recording).*${PAID_PLAN}`, "i"), "locker.limit.sharing"],
  [/friend-share limit/i, "locker.limit.dailyShare"],
  [/portfolio (media )?items/i, "locker.limit.portfolio"],
  [/^upgrade\b.*\brecord/i, "storage.recording.notIncluded"],
  [new RegExp(`\\bupgrad|${PAID_PLAN}`, "i"), "locker.limit.other"],
];

/** Text to show for a sentence from the server. Unchanged unless it is a plan refusal on an iOS store build. */
export function planSafeServerText(message: string): string {
  if (canMentionPlanUpgrade(Platform.OS)) return message;
  const key = REFUSALS.find(([pattern]) => pattern.test(message))?.[1];
  return key ? i18next.t(key) : message;
}

/** The same for an error body, in place, so that every screen that reads it is covered. */
export function makeErrorBodyPlanSafe(body: unknown): void {
  if (!body || typeof body !== "object") return;
  const fields = body as Record<string, unknown>;
  for (const name of ["error", "message", "reason"]) {
    const value = fields[name];
    if (typeof value === "string") fields[name] = planSafeServerText(value);
  }
}
