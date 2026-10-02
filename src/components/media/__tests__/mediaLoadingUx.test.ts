import fs from "fs";
import path from "path";

const read = (name: string) =>
  fs.readFileSync(path.join(__dirname, "..", name), "utf8");

describe("media loading UX", () => {
  it("uses a neutral progress indicator without centered brand artwork", () => {
    const source = read("MediaLoadingOverlay.tsx");

    expect(source).toContain("ActivityIndicator");
    expect(source).not.toContain("netqwixMark");
    expect(source).not.toContain("brandImages");
  });

  it("ends video loading when playback reaches a terminal error", () => {
    const source = read("NativeMediaSurface.tsx");
    const clipPlayer = fs.readFileSync(
      path.join(
        __dirname,
        "../../../features/calling/components/ClipPlayer.tsx"
      ),
      "utf8"
    );

    expect(source).toContain("MEDIA_LOAD_TIMEOUT_MS");
    expect(source).toMatch(
      /const failInitialLoad[\s\S]*setVideoInitialLoading\(false\)[\s\S]*setIsBuffering\(false\)/
    );
    expect(source).toMatch(
      /status === "error"[\s\S]{0,100}failInitialLoad\(\)/
    );
    expect(clipPlayer).toContain("CLIP_INITIAL_LOAD_TIMEOUT_MS");
    expect(clipPlayer).toContain("player.replaceAsync");
  });

  it("bounds PDF rendering and waits for the rendered-ready event", () => {
    const webView = read("InAppPdfWebView.tsx");
    const viewer = fs.readFileSync(
      path.join(
        __dirname,
        "../../../features/dashboard/components/locker/LockerViewerModal.tsx"
      ),
      "utf8"
    );
    const resolver = fs.readFileSync(
      path.join(__dirname, "../../../lib/resolvePdfForViewing.ts"),
      "utf8"
    );

    expect(webView).toContain("PDF_RENDER_TIMEOUT_MS");
    expect(webView).toContain('data === "ready"');
    expect(resolver).toContain("PDF_RESOLVE_TIMEOUT_MS");
    expect(viewer).toContain("setLoading(canRenderInApp)");
    expect(viewer).toContain("setErrorDetail(");
  });
});
