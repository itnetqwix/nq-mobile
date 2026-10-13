import {
  GAME_PLAN_FRAME_TITLE_MAX,
  GAME_PLAN_NOTES_MAX,
  GAME_PLAN_TITLE_MAX,
  clampGamePlanField,
  clampGamePlanItem,
  clampGamePlanItems,
} from "../gamePlanLimits";
import { toReportDataPayload } from "../reportDataUtils";

describe("game plan limits", () => {
  it("uses 20 / 35 / 100", () => {
    expect([GAME_PLAN_TITLE_MAX, GAME_PLAN_FRAME_TITLE_MAX, GAME_PLAN_NOTES_MAX]).toEqual([
      20, 35, 100,
    ]);
  });

  it("truncates at the boundary and keeps shorter values intact", () => {
    expect(clampGamePlanField("a".repeat(20), 20)).toHaveLength(20);
    expect(clampGamePlanField("a".repeat(21), 20)).toHaveLength(20);
    expect(clampGamePlanField("short", 20)).toBe("short");
    expect(clampGamePlanField(null, 20)).toBe("");
  });

  it("flattens newlines in single-line fields but keeps them in notes", () => {
    expect(clampGamePlanField("a\nb", 20, { singleLine: true })).toBe("a b");
    expect(clampGamePlanField("a\nb", 100)).toBe("a\nb");
  });

  it("clamps item title (35) and notes (100), leaving imageUrl and clean items alone", () => {
    const long = { imageUrl: "k", title: "t".repeat(60), description: "d".repeat(150) };
    const out = clampGamePlanItem(long);
    expect(out.title).toHaveLength(35);
    expect(out.description).toHaveLength(100);
    expect(out.imageUrl).toBe("k");
    const clean = { imageUrl: "k", title: "ok", description: "fine" };
    expect(clampGamePlanItem(clean)).toBe(clean);
    expect(clampGamePlanItems([clean])[0]).toBe(clean);
  });

  it("toReportDataPayload never emits over-limit captions", () => {
    const [row] = toReportDataPayload([
      { imageUrl: "k", title: "t".repeat(80), description: "d".repeat(300) },
    ]);
    expect(row.title).toHaveLength(35);
    expect(row.description).toHaveLength(100);
  });
});
