/**
 * Runtime checks for whether the native WebRTC stack can run.
 * Expo Go does not ship react-native-webrtc — use a dev client or EAS build.
 */

import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

export type NativeCallBlockReason =
  | "expo_go"
  | "webrtc_missing"
  | "module_load_failed"
  | "disabled";

/** True when running inside the Expo Go app (not a custom dev client / store build). */
export function isExpoGoRuntime(): boolean {
  if (Platform.OS === "web") return false;
  return isRunningInExpoGo();
}

/** Best-effort: verify the WebRTC native module is linked. */
export function isWebRTCModuleLinked(): boolean {
  if (Platform.OS === "web") return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const webrtc = require("react-native-webrtc");
    return typeof webrtc?.RTCPeerConnection === "function";
  } catch {
    return false;
  }
}

export function isDevClientBuild(): boolean {
  return Constants.executionEnvironment === "bare" && __DEV__;
}

export function getNativeCallBlockReason(loadError?: string | null): NativeCallBlockReason {
  if (isExpoGoRuntime()) return "expo_go";
  if (!isWebRTCModuleLinked()) return "webrtc_missing";
  if (loadError) return "module_load_failed";
  return "disabled";
}

export function canUseNativeCallStack(): boolean {
  if (isExpoGoRuntime()) return false;
  const linked = isWebRTCModuleLinked();
  if (__DEV__ && !linked) {
    // eslint-disable-next-line no-console
    console.warn(
      "[nativeCall] WebRTC module not linked — rebuild dev client: npm run ios:device / android:install-dev"
    );
  }
  return linked;
}

export function getNativeCallUnavailableMessage(loadError?: string | null): {
  reason: NativeCallBlockReason;
  title: string;
  body: string;
  hint: string;
  rebuildRequired: boolean;
} {
  const reason = getNativeCallBlockReason(loadError);

  if (reason === "expo_go") {
    return {
      reason,
      title: "Native video lessons need a dev build",
      body:
        "You opened this app in Expo Go. Instant and scheduled lessons use fully native in-app video (like Google Meet), not a web page inside the app.",
      hint: "After installing the dev build, join the lesson again — all UI (camera, clips, timer) runs in the app.",
      rebuildRequired: true,
    };
  }

  if (reason === "webrtc_missing") {
    return {
      reason,
      title: "This app install is missing native video",
      body:
        "Live lessons need react-native-webrtc compiled into the app binary. JavaScript-only updates (Metro reload or OTA) cannot add it — you need a fresh native build.",
      hint: "Install a new build from TestFlight / Play internal, or rebuild locally with expo prebuild && expo run:ios --device (or run:android).",
      rebuildRequired: true,
    };
  }

  if (reason === "module_load_failed") {
    return {
      reason,
      title: "Video lesson failed to load",
      body:
        loadError ??
        "The native meeting screen could not start. This usually means the installed app binary is out of date compared to the JavaScript bundle.",
      hint: "Rebuild and reinstall the NetQwix app, then reload and join again.",
      rebuildRequired: true,
    };
  }

  return {
    reason,
    title: "Unable to start lesson",
    body: "Native calling could not be started on this device.",
    hint: "",
    rebuildRequired: false,
  };
}
