import type { EducationResource } from "../api/educationApi";

export type EducationSection = { category: string; items: EducationResource[] };

/**
 * Groups items into one section per category. Sections appear in the order of their first item
 * (the server already sorts by `order`), and items keep the server order inside a section.
 * Items without a link are dropped: a row that opens nothing is worse than no row.
 */
export function groupEducationResources(
  items: readonly EducationResource[],
  fallbackCategory = "General"
): EducationSection[] {
  const sections = new Map<string, EducationResource[]>();
  for (const item of items) {
    if (!item?.url) continue;
    const key = item.category?.trim() || fallbackCategory;
    const list = sections.get(key);
    if (list) list.push(item);
    else sections.set(key, [item]);
  }
  return Array.from(sections, ([category, list]) => ({ category, items: list }));
}

/** Only web links are opened; anything else (javascript:, file:, intent:) is refused. */
export function isOpenableEducationUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim());
}
