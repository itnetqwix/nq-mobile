import {
  absolutePointsToUV,
  layerPointToUV,
  mapUVAcrossSizes,
  scalePointByCanvasSize,
  strokeUVsToLayerPoints,
  uvToLayerPoint,
} from "../coords";
import { parseAnnotationPayload, serializeAnnotationStroke } from "../serialize";
import type { AnnotationStroke } from "../types";

describe("annotation coords (Practice / clip-mode)", () => {
  it("round-trips layer px ↔ UV", () => {
    const size = { width: 400, height: 200 };
    const uv = layerPointToUV(100, 50, size);
    expect(uv).toEqual({ u: 0.25, v: 0.25 });
    expect(uvToLayerPoint(uv.u, uv.v, size)).toEqual({ x: 100, y: 50 });
  });

  it("maps the same UV to identical media fractions across sizes", () => {
    const sender = { width: 400, height: 200 };
    const receiver = { width: 800, height: 400 };
    const uv = layerPointToUV(100, 50, sender);
    const onReceiver = mapUVAcrossSizes(uv, sender, receiver);
    expect(onReceiver).toEqual({ x: 200, y: 100 });
    expect(onReceiver.x / receiver.width).toBeCloseTo(uv.u);
    expect(onReceiver.y / receiver.height).toBeCloseTo(uv.v);
  });

  it("clip-mode canvasSize scale matches UV mapping", () => {
    const sender = { width: 400, height: 200 };
    const local = { width: 800, height: 400 };
    const abs = { x: 100, y: 50 };
    const scaled = scalePointByCanvasSize(abs, sender, local);
    const viaUv = strokeUVsToLayerPoints(absolutePointsToUV([abs], sender), local)[0];
    expect(scaled.x).toBeCloseTo(viaUv.x);
    expect(scaled.y).toBeCloseTo(viaUv.y);
  });
});

describe("annotation serialize", () => {
  it("round-trips freehand layerUv stroke", () => {
    const stroke: AnnotationStroke = {
      points: [
        { u: 0.2, v: 0.3 },
        { u: 0.5, v: 0.6 },
      ],
      color: "#ff0000",
      width: 4,
      kind: "stroke",
      paneIndex: 0,
      stage: "clip",
    };
    const raw = serializeAnnotationStroke(stroke);
    const parsed = parseAnnotationPayload({ strikes: raw }, { width: 400, height: 200 });
    expect(parsed).not.toBeNull();
    expect(parsed).not.toBe("clear");
    if (parsed && parsed !== "clear") {
      expect(parsed.points[0]).toEqual({ u: 0.2, v: 0.3 });
      expect(parsed.paneIndex).toBe(0);
      expect(parsed.stage).toBe("clip");
    }
  });

  it("accepts clip-mode absolute stroke + canvasSize", () => {
    const payload = {
      strikes: JSON.stringify({
        stroke: {
          kind: "freehand",
          points: [
            { x: 100, y: 50 },
            { x: 200, y: 100 },
          ],
          color: "#00ff00",
          width: 3,
        },
      }),
      canvasSize: { width: 400, height: 200 },
    };
    const parsed = parseAnnotationPayload(payload, payload.canvasSize);
    expect(parsed).not.toBeNull();
    if (parsed && parsed !== "clear") {
      expect(parsed.points[0].u).toBeCloseTo(0.25);
      expect(parsed.points[0].v).toBeCloseTo(0.25);
    }
  });
});
