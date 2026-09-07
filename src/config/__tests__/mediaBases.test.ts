describe("mediaBases", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  it("uses production CDN when API is production", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api-netqwix.com";
    delete process.env.EXPO_PUBLIC_S3_BASE_URL;
    delete process.env.EXPO_PUBLIC_S3_BUCKET_URL;
    const mod = require("../mediaBases");
    expect(mod.MEDIA_CDN_BASE).toBe("https://data.netqwix.com");
    expect(mod.S3_BUCKET_BASE).toBe("https://netqwix-prod.s3.us-east-2.amazonaws.com");
    expect(mod.dataCdnUrl("clips/u/v.mp4")).toBe(
      "https://data.netqwix.com/clips/u/v.mp4"
    );
  });

  it("uses staging CDN when API is staging", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api-netqwix.online";
    delete process.env.EXPO_PUBLIC_S3_BASE_URL;
    delete process.env.EXPO_PUBLIC_S3_BUCKET_URL;
    const mod = require("../mediaBases");
    expect(mod.MEDIA_CDN_BASE).toBe("https://data-staging.netqwix.com");
    expect(mod.S3_BUCKET_BASE).toBe("https://netqwix-staging.s3.us-east-2.amazonaws.com");
  });

  it("rewrites prod CDN URLs to staging when on staging API", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api-netqwix.online";
    const mod = require("../mediaBases");
    expect(
      mod.rewriteMediaUrlToConfiguredEnv(
        "https://data.netqwix.com/clips/u/v.mp4"
      )
    ).toBe("https://data-staging.netqwix.com/clips/u/v.mp4");
  });

  it("honors explicit EXPO_PUBLIC_S3_BASE_URL override", () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api-netqwix.com";
    process.env.EXPO_PUBLIC_S3_BASE_URL = "https://data-staging.netqwix.com";
    const mod = require("../mediaBases");
    expect(mod.MEDIA_CDN_BASE).toBe("https://data-staging.netqwix.com");
  });
});
