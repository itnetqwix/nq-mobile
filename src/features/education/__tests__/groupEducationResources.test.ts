import type { EducationResource } from "../api/educationApi";
import { groupEducationResources, isOpenableEducationUrl } from "../lib/groupEducationResources";

const item = (o: Partial<EducationResource>): EducationResource => ({
  _id: "x",
  title: "t",
  description: "",
  type: "pdf",
  url: "https://data.netqwix.com/a.pdf",
  thumbnailUrl: null,
  category: "Getting started",
  order: 0,
  ...o,
});

describe("groupEducationResources", () => {
  it("groups by category, keeping first-seen section order and server item order", () => {
    const out = groupEducationResources([
      item({ _id: "1", category: "Getting started" }),
      item({ _id: "2", category: "Growing" }),
      item({ _id: "3", category: "Getting started" }),
    ]);
    expect(out.map((s) => s.category)).toEqual(["Getting started", "Growing"]);
    expect(out[0].items.map((i) => i._id)).toEqual(["1", "3"]);
  });

  it("does not cap the number of items (50-item regression guard)", () => {
    const many = Array.from({ length: 120 }, (_, i) => item({ _id: String(i) }));
    expect(groupEducationResources(many)[0].items).toHaveLength(120);
  });

  it("drops items without a link and falls back for a blank category", () => {
    const out = groupEducationResources([item({ url: "" }), item({ _id: "b", category: "  " })], "General");
    expect(out).toHaveLength(1);
    expect(out[0].category).toBe("General");
  });
});

describe("isOpenableEducationUrl", () => {
  it("allows http(s) only", () => {
    expect(isOpenableEducationUrl("https://data.netqwix.com/a.pdf")).toBe(true);
    expect(isOpenableEducationUrl("javascript:alert(1)")).toBe(false);
    expect(isOpenableEducationUrl("file:///etc/passwd")).toBe(false);
    expect(isOpenableEducationUrl("")).toBe(false);
  });
});
