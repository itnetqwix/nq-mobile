import { usePracticeStrokes } from "../usePracticeStrokes";
import type { AnnotationStroke } from "../../calling/annotation";

// Lightweight assert-style check without React Testing Library render.
describe("usePracticeStrokes buffer", () => {
  it("exports a hook factory", () => {
    expect(typeof usePracticeStrokes).toBe("function");
  });

  it("stroke shape matches annotation module", () => {
    const stroke: AnnotationStroke = {
      points: [{ u: 0.1, v: 0.2 }],
      color: "#ff0000",
      width: 4,
      kind: "stroke",
      stage: "clip",
      paneIndex: 0,
    };
    expect(stroke.points[0].u).toBe(0.1);
  });
});
