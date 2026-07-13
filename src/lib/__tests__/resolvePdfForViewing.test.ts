import fs from "fs";
import path from "path";
import { pdfReadAccessDirectoryFromFileUri } from "../pdfPathUtils";
import { buildPdfJsViewerHtml } from "../pdfJsViewerHtml";

describe("cross-platform PDF helpers", () => {
  it("computes iOS read-access directory from file URI", () => {
    expect(pdfReadAccessDirectoryFromFileUri("file:///var/mobile/Containers/Data/pdfs/a.pdf")).toBe(
      "file:///var/mobile/Containers/Data/pdfs/"
    );
    expect(pdfReadAccessDirectoryFromFileUri("content://x")).toBeUndefined();
  });

  it("builds PDF.js viewer HTML that loads a sibling file", () => {
    const html = buildPdfJsViewerHtml("plan.pdf");
    expect(html).toContain("pdf.js");
    expect(html).toContain("plan.pdf");
    expect(html).toContain("getDocument");
    const inject = buildPdfJsViewerHtml("", "inject");
    expect(inject).toContain("__nqLoadPdfBase64");
    expect(inject).toContain("shell-ready");
  });

  it("locker viewer + resolve paths cover Android and iOS", () => {
    const viewer = fs.readFileSync(
      path.join(
        __dirname,
        "../../features/dashboard/components/locker/LockerViewerModal.tsx"
      ),
      "utf8"
    );
    const resolve = fs.readFileSync(
      path.join(__dirname, "../resolvePdfForViewing.ts"),
      "utf8"
    );
    const open = fs.readFileSync(path.join(__dirname, "../openPdfExternally.ts"), "utf8");
    expect(viewer).toContain("InAppPdfWebView");
    expect(viewer).toContain("Open / Share");
    expect(resolve).toContain("getContentUriAsync");
    expect(resolve).toContain("toPlatformAccessiblePdfUri");
    expect(open).toContain('Platform.OS === "android"');
    expect(open).toContain("Share.share");
    expect(open).toContain("openBrowserAsync");
  });
});
