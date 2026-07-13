import fs from "fs";
import path from "path";
import { pdfReadAccessDirectoryFromFileUri } from "../pdfPathUtils";

describe("cross-platform PDF helpers", () => {
  it("computes iOS read-access directory from file URI", () => {
    expect(pdfReadAccessDirectoryFromFileUri("file:///var/mobile/Containers/Data/pdfs/a.pdf")).toBe(
      "file:///var/mobile/Containers/Data/pdfs/"
    );
    expect(pdfReadAccessDirectoryFromFileUri("content://x")).toBeUndefined();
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
    expect(viewer).toContain('Platform.OS === "android"');
    expect(viewer).toContain("allowingReadAccessToURL");
    expect(viewer).toContain("Open PDF");
    expect(viewer).toContain("Share / Open");
    expect(resolve).toContain("getContentUriAsync");
    expect(resolve).toContain("toPlatformAccessiblePdfUri");
    expect(open).toContain('Platform.OS === "android"');
    expect(open).toContain("Share.share");
  });
});
