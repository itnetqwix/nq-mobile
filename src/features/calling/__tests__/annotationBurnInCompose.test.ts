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

describe("mapStrokesToImagePixels: live capture host (cover-cropped stream)", () => {
  const host = { width: 1080, height: 720 };
  const stroke = (u: number, v: number, aspect: { width: number; height: number }) => ({
    points: [{ x: u, y: v }],
    color: "#f00",
    width: 4,
    coordSpace: "contentUv",
    contentAspect: aspect,
    contentFit: "cover" as const,
    sourceCanvasSize: { width: 360, height: 640 },
  });

  it("portrait stream: lands where the cover crop puts that picture point, not at v * height", () => {
    // 9:16 stream covers 1080x720 as 1080x1920, shifted up by 600px.
    const [m] = mapStrokesToImagePixels([stroke(0.5, 0.4, { width: 9, height: 16 })], host, host, {
      baseFit: "cover",
    });
    expect(m.points![0].x).toBeCloseTo(540);
    expect(m.points![0].y).toBeCloseTo(-600 + 0.4 * 1920); // 168
    // The old edge-to-edge mapping put it at 288 — a visible offset in the PDF.
    const [old] = mapStrokesToImagePixels([stroke(0.5, 0.4, { width: 9, height: 16 })], host, host);
    expect(old.points![0].y).toBeCloseTo(288);
  });

  it("landscape 16:9 stream: crops the sides, so u=0 is left of the image", () => {
    const [m] = mapStrokesToImagePixels([stroke(0, 0.5, { width: 16, height: 9 })], host, host, {
      baseFit: "cover",
    });
    expect(m.points![0].x).toBeCloseTo(-100);
    expect(m.points![0].y).toBeCloseTo(360);
  });

  it("stream aspect equal to the host aspect maps edge to edge", () => {
    const [m] = mapStrokesToImagePixels([stroke(0.25, 0.75, { width: 3, height: 2 })], host, host, {
      baseFit: "cover",
    });
    expect(m.points![0].x).toBeCloseTo(270);
    expect(m.points![0].y).toBeCloseTo(540);
  });

  it("keeps line width proportional to the picture it was drawn on", () => {
    // Tile showed the 9:16 picture at 360 wide; the image shows it 1080 wide.
    const [m] = mapStrokesToImagePixels([stroke(0.5, 0.5, { width: 9, height: 16 })], host, host, {
      baseFit: "cover",
    });
    expect(m.width).toBeCloseTo(12);
  });

  it("maps shape bounds through the same cover rect", () => {
    const s = {
      ...stroke(0, 0, { width: 9, height: 16 }),
      points: [],
      kind: "rect",
      shapeBounds: { x0: 0.25, y0: 0.4, x1: 0.75, y1: 0.5 },
    };
    const [m] = mapStrokesToImagePixels([s], host, host, { baseFit: "cover" });
    expect(m.shapeBounds!.x0).toBeCloseTo(270);
    expect(m.shapeBounds!.x1).toBeCloseTo(810);
    expect(m.shapeBounds!.y0).toBeCloseTo(168);
    expect(m.shapeBounds!.y1).toBeCloseTo(360);
  });

  it("clip frames (baseFit frame) are unchanged: whole frame, edge to edge", () => {
    const [m] = mapStrokesToImagePixels(
      [stroke(0.5, 0.4, { width: 9, height: 16 })],
      host,
      { width: 540, height: 960 }
    );
    expect(m.points![0].x).toBeCloseTo(270);
    expect(m.points![0].y).toBeCloseTo(384);
  });
});

describe("strokeLooksLikeUv", () => {
  it("does not read an absolute-px stroke near the origin as UV", () => {
    const [m] = mapStrokesToImagePixels(
      [
        {
          points: [{ x: 0.5, y: 0.5 }],
          color: "#00f",
          width: 4,
          sourceCanvasSize: { width: 400, height: 800 },
        },
      ],
      { width: 400, height: 800 },
      { width: 1080, height: 2160 }
    );
    expect(m.points![0].x).toBeCloseTo(1.35);
  });

  it("still treats an undeclared stroke with no source canvas as UV", () => {
    const [m] = mapStrokesToImagePixels(
      [{ points: [{ x: 0.5, y: 0.5 }], color: "#00f", width: 4 }],
      { width: 400, height: 800 },
      { width: 1000, height: 2000 }
    );
    expect(m.points![0].x).toBeCloseTo(500);
  });
});

