const path = require("path");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const projectRoot = __dirname;
// Wraps expo's default config and adds Debug IDs so uploaded source maps match bundles.
const config = getSentryExpoConfig(projectRoot);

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
