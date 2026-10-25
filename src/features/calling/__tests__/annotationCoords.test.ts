import {
  canvasPointToContentUV,
  contentUVToCanvasPoint,
  getObjectFitContainRect,
  getObjectFitCoverRect,
  insetsFromMeasuredRect,
  isOverlayPointInContent,
  overlayPointToLocalVideoPoint,
  localVideoPointToOverlayPoint,
  resolveAnnotationMappingFrame,
  resolveClipContentInsets,
} from "../annotationCoords";

const ASPECT_16_9 = { width: 16, height: 9 };

function roundTripContain(
  frameW: number,
  frameH: number,
  x: number,
  y: number
): { u: number; v: number } | null {
  const uv = canvasPointToContentUV(x, y, frameW, frameH, ASPECT_16_9, "contain");
  if (!uv) return null;
  const pt = contentUVToCanvasPoint(uv.u, uv.v, frameW, frameH, ASPECT_16_9, "contain");
  if (!pt) return null;
  return canvasPointToContentUV(pt.x, pt.y, frameW, frameH, ASPECT_16_9, "contain");
}

describe("annotationCoords", () => {
  it("rejects letterbox and accepts the contain picture", () => {
    const rect = getObjectFitContainRect(400, 800, 16, 9);
    expect(rect).not.toBeNull();
    expect(
      isOverlayPointInContent(2, 2, 400, 800, ASPECT_16_9, "contain")
    ).toBe(false);
    expect(
      isOverlayPointInContent(
        rect!.x + rect!.width / 2,
        rect!.y + rect!.height / 2,
        400,
        800,
        ASPECT_16_9,
        "contain"
      )
    ).toBe(true);
  });

  it("round-trips overlay points through contain UV", () => {
    const rect = getObjectFitContainRect(400, 800, 16, 9);
    expect(rect).not.toBeNull();
    const cx = rect!.x + rect!.width * 0.35;
    const cy = rect!.y + rect!.height * 0.62;
    const uv = roundTripContain(400, 800, cx, cy);
    expect(uv).not.toBeNull();
    expect(uv!.u).toBeCloseTo(0.35, 5);
    expect(uv!.v).toBeCloseTo(0.62, 5);
  });

  it("round-trips overlay points through cover UV", () => {
    const rect = getObjectFitCoverRect(400, 800, 16, 9);
    expect(rect).not.toBeNull();
    const x = rect!.x + rect!.width * 0.5;
    const y = rect!.y + rect!.height * 0.25;
    const uv = canvasPointToContentUV(x, y, 400, 800, ASPECT_16_9, "cover");
    expect(uv).not.toBeNull();
    const pt = contentUVToCanvasPoint(uv!.u, uv!.v, 400, 800, ASPECT_16_9, "cover");
    expect(pt).not.toBeNull();
    const uv2 = canvasPointToContentUV(pt!.x, pt!.y, 400, 800, ASPECT_16_9, "cover");
    expect(uv2!.u).toBeCloseTo(uv!.u, 5);
    expect(uv2!.v).toBeCloseTo(uv!.v, 5);
  });

  it("uses larger video rect for trainee (no trainer controls)", () => {
    const canvas = { width: 390, height: 700 };
    const trainer = resolveClipContentInsets(canvas, { mode: "single", trainerControls: true });
    const trainee = resolveClipContentInsets(canvas, { mode: "single", trainerControls: false });
    const trainerFrame = resolveAnnotationMappingFrame(canvas, { contentInsets: trainer });
    const traineeFrame = resolveAnnotationMappingFrame(canvas, { contentInsets: trainee });
    expect(traineeFrame.height).toBeGreaterThan(trainerFrame.height);
    expect(traineeFrame.height - trainerFrame.height).toBeGreaterThan(50);
  });

  it("splits dual-locked panes into distinct top/bottom rects", () => {
    const canvas = { width: 390, height: 700 };
    const topInsets = resolveClipContentInsets(canvas, {
      mode: "dual-locked",
      paneIndex: 0,
      trainerControls: true,
    });
    const bottomInsets = resolveClipContentInsets(canvas, {
      mode: "dual-locked",
      paneIndex: 1,
      trainerControls: true,
    });
    const top = resolveAnnotationMappingFrame(canvas, { contentInsets: topInsets });
    const bottom = resolveAnnotationMappingFrame(canvas, { contentInsets: bottomInsets });
    expect(top.offsetY).toBe(0);
    expect(bottom.offsetY).toBeGreaterThan(top.height);
    expect(top.height + bottom.height).toBeLessThan(canvas.height);
  });

  it("uses full-height frame for dual-unlocked focused pane", () => {
    const canvas = { width: 390, height: 700 };
    const stacked = resolveClipContentInsets(canvas, {
      mode: "dual-unlocked",
      paneIndex: 0,
      trainerControls: true,
      focused: false,
    });
    const focused = resolveClipContentInsets(canvas, {
      mode: "dual-unlocked",
      paneIndex: 0,
      trainerControls: true,
      focused: true,
    });
    const stackedFrame = resolveAnnotationMappingFrame(canvas, { contentInsets: stacked });
    const focusedFrame = resolveAnnotationMappingFrame(canvas, { contentInsets: focused });
    expect(focusedFrame.height).toBeGreaterThan(stackedFrame.height);
  });

  it("keeps a stacked-pane stroke on the same video spot after expanding to big screen", () => {
    // Locked stack pane (half height) vs the same pane expanded full height.
    const stacked = { w: 390, h: 300 };
    const expanded = { w: 390, h: 640 };
    const stackedPic = getObjectFitContainRect(stacked.w, stacked.h, 16, 9)!;
    const drawX = stackedPic.x + stackedPic.width * 0.3;
    const drawY = stackedPic.y + stackedPic.height * 0.7;
    const uv = canvasPointToContentUV(drawX, drawY, stacked.w, stacked.h, ASPECT_16_9, "contain")!;
    const pt = contentUVToCanvasPoint(uv.u, uv.v, expanded.w, expanded.h, ASPECT_16_9, "contain")!;
    const expandedPic = getObjectFitContainRect(expanded.w, expanded.h, 16, 9)!;
    expect((pt.x - expandedPic.x) / expandedPic.width).toBeCloseTo(0.3, 5);
    expect((pt.y - expandedPic.y) / expandedPic.height).toBeCloseTo(0.7, 5);
    expect(pt.y).toBeGreaterThan(expandedPic.y);
  });

  it("prefers measured rect over analytic insets", () => {
    const canvas = { width: 400, height: 800 };
    const measured = { x: 12, y: 48, width: 376, height: 620 };
    const fromMeasured = resolveAnnotationMappingFrame(canvas, { measuredContentRect: measured });
    const fromInsets = resolveAnnotationMappingFrame(canvas, {
      contentInsets: insetsFromMeasuredRect(canvas, measured),
    });
    expect(fromMeasured).toEqual({
      width: measured.width,
      height: measured.height,
      offsetX: measured.x,
      offsetY: measured.y,
    });
    expect(fromInsets.width).toBe(measured.width);
    expect(fromInsets.height).toBe(measured.height);
  });

  it("round-trips zoom/pan overlay transforms", () => {
    const frame = { width: 360, height: 640, offsetX: 15, offsetY: 40 };
    const zoomPan = { zoom: 1.8, pan: { x: 12, y: -8 } };
    const overlay = { x: 120, y: 280 };
    const local = overlayPointToLocalVideoPoint(
      overlay.x,
      overlay.y,
      frame,
      ASPECT_16_9,
      "contain",
      zoomPan
    );
    const back = localVideoPointToOverlayPoint(
      local.x,
      local.y,
      frame,
      ASPECT_16_9,
      "contain",
      zoomPan
    );
    expect(back.x).toBeCloseTo(overlay.x, 4);
    expect(back.y).toBeCloseTo(overlay.y, 4);
  });
});

describe("buildGamePlanPdfHtml layout", () => {
  it("renders cover with two screenshots then paired frames and expert card", async () => {
    const { buildGamePlanPdfHtml } = await import("../gamePlanPdfHtml");
    const html = buildGamePlanPdfHtml(
      [
        "data:image/jpeg;base64,abc",
        "data:image/jpeg;base64,def",
        "data:image/jpeg;base64,ghi",
      ],
      "Forehand topspin",
      "Session focus notes",
      [
        { imageUrl: "k1", title: "Contact", description: "Contact point" },
        { imageUrl: "k2", title: "Follow through", description: "Finish high" },
        { imageUrl: "k3", title: "Finish", description: "Hold the line" },
      ],
      {
        traineeName: "Alex Trainee",
        trainerName: "Coach Pat",
        trainerAbout: "USPTA certified",
        trainerSpecialty: "Tennis · Swing path",
        trainerImageDataUrl: "data:image/jpeg;base64,photo",
        purpose: "Created after live lesson review.",
        logoDataUrl: "data:image/png;base64,logo",
      }
    );
    expect(html).toContain("coverLogo");
    expect(html).toContain("Forehand topspin");
    expect(html).toContain("Student");
    expect(html).toContain("Alex Trainee");
    expect(html).toContain("Date");
    expect(html).toContain("figBadge");
    expect(html).toContain("Expert");
    expect(html).toContain("Coach Pat");
    expect(html).not.toContain('<span class="metaLabel">Expert</span>');
    expect(html).not.toContain('<span class="metaLabel">Enthusiast</span>');
    expect(html).not.toContain('<span class="metaLabel">Lesson</span>');
    expect(html).not.toContain('<span class="metaLabel">Frames</span>');
    expect(html).not.toContain("Clips reviewed");
    expect(html).toContain("framesPage");
    expect(html).toContain("frameRow");
    expect(html).toContain("frameImgCol");
    expect(html).toContain("frameTextCol");
    expect(html).not.toContain("framesPage--hero");
    expect(html).not.toContain("frameRow--hero");
    expect(html).toContain("Session frames");
    expect(html).toContain("pageLogo");
    expect(html).toContain("Contact point");
    expect(html).toContain("Finish high");
    expect(html).toContain("Hold the line");
    expect(html).toContain("expertCard");
    expect(html).toContain("expertPhotoImg");
    expect(html).toContain("USPTA certified");
    expect(html).toContain("Tennis · Swing path");
    expect(html).not.toContain("Topic:");
    expect(html).not.toContain("framePageNotes");
    expect(html).not.toContain("Created by");
  });

  it("puts date, duration, and dual time zones in the expert session footer", async () => {
    const { buildGamePlanPdfHtml } = await import("../gamePlanPdfHtml");
    const html = buildGamePlanPdfHtml(
      ["data:image/jpeg;base64,abc"],
      "Serve review",
      "",
      [{ imageUrl: "k1", title: "Toss", description: "Stable toss" }],
      {
        trainerName: "Pat",
        traineeName: "Alex",
        sessionId: "abc123456789",
        startTime: "2026-07-15T19:00:00.000Z",
        endTime: "2026-07-15T19:30:00.000Z",
        durationMinutes: 30,
        trainerTimeZone: "Europe/London",
        traineeTimeZone: "America/New_York",
        timeZone: "America/New_York",
      }
    );
    expect(html).toContain("expertSessionMeta");
    expect(html).not.toContain('class="coverFooter"');
    expect(html).toContain("Date");
    expect(html).toContain("Duration");
    expect(html).toContain("30 min");
    expect(html).toContain("Session ID");
    expect(html).toContain("Enthusiast time");
    expect(html).toContain("Expert time");
    expect(html).toContain("America/New_York");
    expect(html).toContain("Europe/London");
  });
});

describe("annotationStrokeScale", () => {
  const { annotationStrokeScale } = require("../annotationCoords");
  const landscape = { width: 1920, height: 1080 };

  it("is 1 when both devices show the video at the same size", () => {
    expect(
      annotationStrokeScale({ width: 400, height: 225 }, { width: 400, height: 225 }, landscape, "contain")
    ).toBe(1);
  });

  it("scales with the video box, not the layer box", () => {
    // Sender layer was the video box (400 wide); receiver layer is a taller frame whose
    // contain rect is 200 wide -> half the size.
    expect(
      annotationStrokeScale({ width: 400, height: 225 }, { width: 200, height: 400 }, landscape, "contain")
    ).toBeCloseTo(0.5, 5);
  });

  it("ignores placeholder sender canvases (1x1 default from snapshots)", () => {
    expect(
      annotationStrokeScale({ width: 1, height: 1 }, { width: 400, height: 225 }, landscape, "contain")
    ).toBe(1);
    expect(annotationStrokeScale(undefined, { width: 400, height: 225 }, landscape, "contain")).toBe(1);
  });

  it("clamps extreme ratios", () => {
    expect(
      annotationStrokeScale({ width: 3000, height: 1700 }, { width: 100, height: 56 }, null, "contain")
    ).toBe(0.25);
  });
});

describe("pillarbox bars", () => {
  it("keeps out-of-picture UVs and round-trips them", () => {
    // 9:16 clip in a 400x300 frame → pillarbox bars left/right of the picture.
    const aspect = { width: 9, height: 16 };
    const uv = canvasPointToContentUV(5, 150, 400, 300, aspect, "contain");
    expect(uv!.u).toBeLessThan(0);
    const p = contentUVToCanvasPoint(uv!.u, uv!.v, 400, 300, aspect, "contain");
    expect(p!.x).toBeCloseTo(5, 3);
    expect(p!.y).toBeCloseTo(150, 3);
  });
});
