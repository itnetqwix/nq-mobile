/**
 * Closing / reopening the annotation tool must keep existing strokes — only the
 * toolbar Clear button wipes the canvas.
 */
import fs from "fs";
import path from "path";

const src = fs.readFileSync(
  path.join(__dirname, "../meeting/useMeetingAnnotationController.ts"),
  "utf8"
);

function callbackBody(name: string): string {
  const start = src.indexOf(`const ${name} = useCallback(`);
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf("}, [", start);
  return src.slice(start, end);
}

describe("annotation toggles keep strokes", () => {
  it.each(["handleAnnotationToggle", "handleAnnotationToolbarDrawingToggle"])(
    "%s never clears the canvas",
    (name) => {
      const body = callbackBody(name);
      expect(body).not.toContain("clearCanvas");
      expect(body).not.toContain("setAnnotationLayerKey");
      expect(body).toContain("setTrainerDrawingEnabled(false)");
    }
  );
});
