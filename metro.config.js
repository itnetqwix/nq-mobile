const path = require("path");
const {
  unstableBeforeAssetSerializationDebugIdPlugin: posthogDebugIdPlugin,
} = require("posthog-react-native/metro");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const projectRoot = __dirname;
// Wraps expo's default config and adds both PostHog Chunk IDs and Sentry Debug IDs
// so uploaded Hermes source maps match bundles in both tools.
const config = getSentryExpoConfig(projectRoot, {
  unstable_beforeAssetSerializationPlugins: [posthogDebugIdPlugin],
});

// ponytail: one alias root — matches `@/…` imports across the app.
// LiveKit's WebRTC fork replaces community react-native-webrtc (dual pods break Xcode).
config.resolver.alias = {
  ...(config.resolver.alias ?? {}),
  "@": path.resolve(projectRoot, "src"),
  "react-native-webrtc": path.resolve(
    projectRoot,
    "node_modules/@livekit/react-native-webrtc"
  ),
};

module.exports = config;
