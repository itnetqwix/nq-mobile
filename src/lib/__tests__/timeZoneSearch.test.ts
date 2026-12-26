/** The bundled list uses old city names, so "Kolkata" or "Kyiv" matched nothing. */
import { readFileSync } from "fs";
import path from "path";
import { IANA_TIME_ZONES, searchTimeZones } from "../timeZones";

it.each([
  ["kolk", "Asia/Calcutta"],
  ["kyiv", "Europe/Kiev"],
  ["ho chi", "Asia/Saigon"],
  ["kathmandu", "Asia/Katmandu"],
  ["yangon", "Asia/Rangoon"],
  ["new york", "America/New_York"],
  ["calcutta", "Asia/Calcutta"],
  ["tokyo", "Asia/Tokyo"],
])("finds %s", (query, zone) => {
  expect(IANA_TIME_ZONES).toContain(zone);
  expect(searchTimeZones(query)).toContain(zone);
});

it("returns everything for an empty search and nothing for nonsense", () => {
  expect(searchTimeZones("  ")).toHaveLength(IANA_TIME_ZONES.length);
  expect(searchTimeZones("zzzz")).toHaveLength(0);
});

it("tells the member when nothing matches", () => {
  const modal = readFileSync(path.join(__dirname, "../../components/ui/TimeZoneSearchModal.tsx"), "utf8");
  expect(modal).toContain("ListEmptyComponent");
  expect(modal).toContain('t("common.timezoneNoResults")');
});
