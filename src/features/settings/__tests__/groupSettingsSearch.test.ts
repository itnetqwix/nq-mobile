import { groupSettingsSearch } from "../lib/groupSettingsSearch";

describe("groupSettingsSearch", () => {
  it("returns no groups for no rows", () => {
    expect(groupSettingsSearch([])).toEqual([]);
  });

  it("orders groups by page order and keeps relevance order inside a group", () => {
    const hits = [
      { key: "delete", section: "danger" as const },
      { key: "theme", section: "appearance" as const },
      { key: "blocked", section: "privacy" as const },
      { key: "export", section: "privacy" as const },
    ];
    const groups = groupSettingsSearch(hits);
    expect(groups.map((g) => g.section)).toEqual(["privacy", "appearance", "danger"]);
    expect(groups[0].rows.map((r) => r.key)).toEqual(["blocked", "export"]);
  });
});
