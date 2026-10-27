/** Display order of Settings sections; search results are grouped in this order. */
export const SETTINGS_SECTION_ORDER = [
  "expert",
  "account",
  "storage",
  "security",
  "privacy",
  "friendSharing",
  "notifications",
  "appearance",
  "regional",
  "help",
  "legal",
  "danger",
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_ORDER)[number];

export type SettingsSearchGroup<T> = {
  section: SettingsSectionId;
  rows: T[];
};

/**
 * Groups already-ranked search hits by section. Sections follow the page
 * order; rows inside a section keep their relevance order.
 */
export function groupSettingsSearch<T extends { section: SettingsSectionId }>(
  rows: readonly T[]
): SettingsSearchGroup<T>[] {
  const buckets = new Map<SettingsSectionId, T[]>();
  for (const row of rows) {
    const list = buckets.get(row.section);
    if (list) list.push(row);
    else buckets.set(row.section, [row]);
  }
  return SETTINGS_SECTION_ORDER.filter((id) => buckets.has(id)).map((section) => ({
    section,
    rows: buckets.get(section)!,
  }));
}
