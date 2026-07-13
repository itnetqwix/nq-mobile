/**
 * Pure helpers only — avoid importing resolvePdfForViewing (pulls react-native into Jest).
 */
import { assertLocalFileIsPdf } from "../pdfFileUtils";
import { s3KeyFromMediaUri } from "../pdfPathUtils";

describe("pdfFileUtils", () => {
  it("exports assertLocalFileIsPdf", () => {
    expect(typeof assertLocalFileIsPdf).toBe("function");
  });
});

describe("s3KeyFromMediaUri", () => {
  it("extracts pdf-plan keys from public S3 URLs and rejects local paths", () => {
    expect(
      s3KeyFromMediaUri(
        "https://netqwix-prod.s3.us-east-2.amazonaws.com/pdf-plan/u1/123_ab.pdf"
      )
    ).toBe("pdf-plan/u1/123_ab.pdf");
    expect(s3KeyFromMediaUri("pdf-plan/u1/123_ab.pdf")).toBe("pdf-plan/u1/123_ab.pdf");
    expect(s3KeyFromMediaUri("file:///tmp/x.pdf")).toBeNull();
    expect(s3KeyFromMediaUri("/data/user/0/app/files/x.pdf")).toBeNull();
  });
});
