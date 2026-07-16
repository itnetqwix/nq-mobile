import { replaceLegacyClipTerms } from "../mediaTerms";

describe("media terminology", () => {
  it("rewrites clip/clips to video/videos with casing", () => {
    expect(replaceLegacyClipTerms("Share clips with friends")).toBe(
      "Share videos with friends"
    );
    expect(replaceLegacyClipTerms("Clip unavailable")).toBe("Video unavailable");
    expect(replaceLegacyClipTerms("My Clips library")).toBe("My Videos library");
  });
});
