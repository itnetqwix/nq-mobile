import ianaTimeZones from "./ianaTimeZones.generated.json";

/** Sorted IANA identifiers bundled for consistent behavior across devices. */
export const IANA_TIME_ZONES: readonly string[] = Object.freeze(
  [...(ianaTimeZones as string[])].sort((a, b) => a.localeCompare(b))
);

/** Current city names for zones the list still carries under their old ones. */
const RENAMED: Record<string, string> = {
  "Africa/Asmera": "Asmara",
  "America/Godthab": "Nuuk",
  "Asia/Calcutta": "Kolkata",
  "Asia/Katmandu": "Kathmandu",
  "Asia/Rangoon": "Yangon",
  "Asia/Saigon": "Ho_Chi_Minh",
  "Atlantic/Faeroe": "Faroe",
  "Europe/Kiev": "Kyiv",
};

/** Match on the zone id or its current city name; spaces count as underscores. */
export function searchTimeZones(query: string): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  if (!q) return IANA_TIME_ZONES as string[];
  return IANA_TIME_ZONES.filter((z) => `${z} ${RENAMED[z] ?? ""}`.toLowerCase().includes(q));
}
