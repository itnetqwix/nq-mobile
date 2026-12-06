// Wraps app.json so PostHog's native Hermes sourcemap + iOS dSYM / Android symbol
// upload plugin activates automatically when build credentials are configured
// (EAS Secrets or local release env), without failing builds where they aren't set yet.
module.exports = ({ config }) => {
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
