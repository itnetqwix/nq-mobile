// Wraps app.json so PostHog's native Hermes sourcemap + iOS dSYM / Android symbol
// upload plugin activates automatically when build credentials are configured
// (EAS Secrets or local release env), without failing builds where they aren't set yet.
module.exports = ({ config: baseConfig }) => {
  let config = baseConfig;

  // Store builds (production / testflight) must not ship the dev-only localhost ATS
  // exceptions (App Review 5.1.1 / ATS hygiene). Dev and preview clients keep them
  // so `http://localhost:8000` backends keep working.
  const profile = (process.env.EAS_BUILD_PROFILE || "").trim();
  if (profile === "production" || profile === "testflight") {
    const infoPlist = { ...(config.ios?.infoPlist ?? {}) };
    delete infoPlist.NSAppTransportSecurity;
    config = { ...config, ios: { ...config.ios, infoPlist } };
  }

  const hasPostHogKey = Boolean(
    (process.env.HOG_PERSONAL_API_KEY || process.env.POSTHOG_CLI_API_KEY || "").trim() &&
      (process.env.HOG_PROJECT_ID || process.env.POSTHOG_CLI_PROJECT_ID || "").trim()
  );

  if (!hasPostHogKey) {
    return config;
  }

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      [
        "posthog-react-native/expo",
        {
          uploadNativeSymbols: true,
          skipOnConflict: true,
        },
      ],
    ],
  };
};
