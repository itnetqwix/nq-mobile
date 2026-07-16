/**
 * Localize inbox / push copy from the API.
 * API `account_type` stays Trainer | Trainee; user-facing nouns use Expert / Enthusiast.
 */

import i18n from "i18next";
import { getRoleTerm, replaceLegacyRoleTerms } from "./terminology";
import { replaceLegacyClipTerms } from "./mediaTerms";

export type NotificationCopyMeta = Record<string, unknown> | null | undefined;

function metaString(meta: NotificationCopyMeta, ...keys: string[]): string {
  if (!meta) return "";
  for (const key of keys) {
    const v = meta[key];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return "";
}

function roleTerms() {
  return {
    expert: getRoleTerm("trainer"),
    expertPlural: getRoleTerm("trainerPlural"),
    enthusiast: getRoleTerm("trainee"),
    enthusiastPlural: getRoleTerm("traineePlural"),
  };
}

/**
 * Resolve title + body for a notification payload.
 * Prefers `notifications.kinds.{kind}.*` i18n keys; falls back to legacy-term rewrite.
 */
export function localizeNotificationCopy(
  title: string | undefined,
  description: string | undefined,
  meta?: NotificationCopyMeta
): { title: string; description: string } {
  const kind = metaString(meta, "kind").toLowerCase();
  const terms = roleTerms();
  const name =
    metaString(meta, "trainerName", "trainer_name", "uploaderName", "senderName") ||
    metaString(meta, "traineeName", "trainee_name");
  const partnerName = name || terms.expert;

  if (kind) {
    const ns = `notifications.kinds.${kind}`;
    const titleKey = `${ns}.title`;
    const bodyKey = `${ns}.description`;
    const localizedTitle = i18n.t(titleKey, {
      defaultValue: "",
      ...terms,
      name,
      partnerName,
      trainerName: metaString(meta, "trainerName", "trainer_name") || terms.expert,
      traineeName: metaString(meta, "traineeName", "trainee_name") || terms.enthusiast,
    });
    const localizedBody = i18n.t(bodyKey, {
      defaultValue: "",
      ...terms,
      name,
      partnerName,
      trainerName: metaString(meta, "trainerName", "trainer_name") || terms.expert,
      traineeName: metaString(meta, "traineeName", "trainee_name") || terms.enthusiast,
    });

    if (
      typeof localizedTitle === "string" &&
      localizedTitle &&
      localizedTitle !== titleKey
    ) {
      return {
        title: localizedTitle,
        description:
          typeof localizedBody === "string" &&
          localizedBody &&
          localizedBody !== bodyKey
            ? localizedBody
            : replaceLegacyClipTerms(replaceLegacyRoleTerms(description ?? "")),
      };
    }
  }

  return {
    title: replaceLegacyClipTerms(replaceLegacyRoleTerms(title ?? "")),
    description: replaceLegacyClipTerms(replaceLegacyRoleTerms(description ?? "")),
  };
}

export function localizeNotificationItem<T extends Record<string, unknown>>(item: T): T {
  const booking = (item.bookingInfo ?? item.booking_info ?? item.data) as
    | Record<string, unknown>
    | undefined;
  const meta = {
    ...(typeof booking === "object" && booking ? booking : {}),
    ...(typeof item.data === "object" && item.data ? (item.data as object) : {}),
  };
  const rawTitle = String(item.title ?? "");
  const rawBody = String(
    item.description ?? item.body ?? item.message ?? ""
  );
  const { title, description } = localizeNotificationCopy(
    rawTitle,
    rawBody,
    meta
  );
  return {
    ...item,
    title,
    description,
    body: description,
  };
}
