import { dataCdnUrl } from "../imageUtils";
import { gamePlanShareUrl, publicPdfShareUrl } from "../publicPdfShareUrl";

describe("publicPdfShareUrl", () => {
  it("rewrites raw S3 pdf-plan URLs to data CDN", () => {
    expect(
      publicPdfShareUrl(
        "https://netqwix-prod.s3.us-east-2.amazonaws.com/pdf-plan/u1/123_ab.pdf"
      )
    ).toBe(dataCdnUrl("pdf-plan/u1/123_ab.pdf"));
  });

  it("keeps bare keys as data CDN paths", () => {
    expect(publicPdfShareUrl("pdf-plan/u1/abc.pdf")).toBe(
      "https://data.netqwix.com/pdf-plan/u1/abc.pdf"
    );
  });

  it("returns null for local files", () => {
    expect(publicPdfShareUrl("file:///tmp/x.pdf")).toBeNull();
    expect(publicPdfShareUrl("content://media/1")).toBeNull();
  });

  it("preserves netqwix.com game-plan links", () => {
    expect(publicPdfShareUrl("https://netqwix.com/game-plans/abc")).toBe(
      "https://netqwix.com/game-plans/abc"
    );
  });
});

describe("gamePlanShareUrl", () => {
  it("builds a renamed app path for the plan id", () => {
    expect(gamePlanShareUrl("plan_1")).toMatch(/\/game-plans\/plan_1$/);
  });
});
