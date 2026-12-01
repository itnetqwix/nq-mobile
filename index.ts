import "react-native-gesture-handler";
import { LogBox } from "react-native";
import "react-native-reanimated";
import { registerRootComponent } from "expo";

import App from "./App";

// LiveKit RN: patch WebRTC/WebSocket globals once at boot (before any Room).
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@livekit/react-native").registerGlobals();
} catch {
  /* native module absent in Jest / some Expo Go shells */
}

// Third-party deps still import deprecated RN APIs; hush in Metro (we don't own those packages).
const IGNORED_LOG_SUBSTR = [
  "forwardRef render functions accept exactly two parameters",
  "[nq-mobile] forwardRef arity=1",
  "VirtualizedLists should never be nested inside plain ScrollViews",
  "Cannot find native module 'ExpoNetwork'",
  "Failed to get NitroModules",
  "Failed to install Nitro",
  "installJSIBindingsWithRuntime",
  "PushNotificationIOS has been extracted",
  "Clipboard has been extracted",
  "SafeAreaView has been deprecated",
  "ProgressBarAndroid has been extracted",
  "InteractionManager has been deprecated",
  "LogRocket: acceptance task queue has reached maximum size",
  "Cannot connect to Expo CLI",
  "getSnapshot should be cached",
  "ref.measureLayout must be called with a ref to a native component",
];

LogBox.ignoreLogs(IGNORED_LOG_SUBSTR);

function shouldSilence(args: unknown[]): boolean {
  const joined = args
    .map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : ""))
    .join(" ");
  return IGNORED_LOG_SUBSTR.some((s) => joined.includes(s));
}

if (__DEV__) {
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    if (shouldSilence(args)) return;
    if (
      typeof args[0] === "string" &&
      args[0].includes("NativeEventEmitter") &&
      args[0].includes("non-null argument")
    ) {
      return;
    }
    originalConsoleError(...args);
  };

  const originalConsoleWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (shouldSilence(args)) return;
    originalConsoleWarn(...args);
  };
}

registerRootComponent(App);
