jest.mock("../../../config/env", () => ({
  SERVER_GAME_PLAN_PDF_ENABLED: true,
}));

jest.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

jest.mock("../pdfPrint", () => ({
  isPdfPrintAvailable: jest.fn(() => true),
}));

import { Platform } from "react-native";
import { isPdfPrintAvailable } from "../pdfPrint";
import {
  reportPayloadHasImages,
  shouldGenerateClientGamePlanPdf,
  shouldUseServerGamePlanPdfStitch,
} from "../gamePlanPdfStrategy";

const mockIsPdfPrintAvailable = isPdfPrintAvailable as jest.MockedFunction<
  typeof isPdfPrintAvailable
>;

describe("gamePlanPdfStrategy", () => {
  beforeEach(() => {
    mockIsPdfPrintAvailable.mockReturnValue(true);
    (Platform as { OS: string }).OS = "ios";
  });

  it("detects image payloads", () => {
    expect(reportPayloadHasImages([])).toBe(false);
    expect(reportPayloadHasImages([{ imageUrl: "file-1.png" }])).toBe(true);
  });

  it("uses server stitch when enabled and images exist", () => {
    expect(shouldUseServerGamePlanPdfStitch([{ imageUrl: "a.png" }])).toBe(true);
    expect(shouldUseServerGamePlanPdfStitch([])).toBe(false);
  });

  it("skips client PDF on iOS when server stitch is enabled", () => {
    expect(shouldGenerateClientGamePlanPdf([{ imageUrl: "a.png" }])).toBe(false);
  });

  it("prefers client PDF on Android even when server stitch is enabled", () => {
    (Platform as { OS: string }).OS = "android";
    expect(shouldGenerateClientGamePlanPdf([{ imageUrl: "a.png" }])).toBe(true);
  });
});

describe("gamePlanPdfStrategy (server disabled)", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock("../../../config/env", () => ({
      SERVER_GAME_PLAN_PDF_ENABLED: false,
    }));
  });

  it("falls back to client PDF path when env is false", async () => {
    const mod = await import("../gamePlanPdfStrategy");
    expect(mod.shouldUseServerGamePlanPdfStitch([{ imageUrl: "a.png" }])).toBe(false);
  });
});
