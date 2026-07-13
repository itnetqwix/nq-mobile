import { mapStrokesToImagePixels } from "../annotationBurnInMap";

describe("mapStrokesToImagePixels", () => {
  it("maps layer UV center to image center", () => {
    const mapped = mapStrokesToImagePixels(
      [
        {
          points: [{ x: 0.5, y: 0.5 }],
          color: "#f00",
          width: 4,
          coordSpace: "layerUv",
        },
      ],
      { width: 200, height: 400 },
      { width: 1080, height: 1920 }
    );
    expect(mapped[0].points![0].x).toBeCloseTo(540);
    expect(mapped[0].points![0].y).toBeCloseTo(960);
  });

  it("maps canvasPx via sourceCanvasSize into image UV space", () => {
    const mapped = mapStrokesToImagePixels(
      [
        {
          points: [{ x: 540, y: 960 }],
          color: "#0f0",
          width: 4,
          coordSpace: "canvasPx",
          sourceCanvasSize: { width: 1080, height: 1920 },
        },
      ],
      { width: 200, height: 400 },
      { width: 1080, height: 608 }
    );
    expect(mapped[0].points![0].x).toBeCloseTo(540);
    expect(mapped[0].points![0].y).toBeCloseTo(304);
  });
});
