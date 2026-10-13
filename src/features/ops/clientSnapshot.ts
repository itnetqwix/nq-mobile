import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

/** Who is talking: platform, OS, device model and app build. Attached to every ops event. */
export function getClientSnapshot() {
  return {
    platform: Platform.OS,
    os: Device.osVersion ?? null,
    model: Device.modelName ?? null,
    appVersion: Constants.expoConfig?.version ?? null,
    nativeBuild:
      (Constants as { nativeBuildVersion?: string }).nativeBuildVersion ?? null,
  };
}
