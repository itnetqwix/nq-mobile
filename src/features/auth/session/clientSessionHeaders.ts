import Constants from "expo-constants";
import * as Device from "expo-device";
import NetInfo from "@react-native-community/netinfo";
import { Dimensions, Platform } from "react-native";
import { sanitizeHttpHeaderValue } from "../../../lib/http/sanitizeHttpHeaders";

function stableDeviceId(): string {
  const c = Constants as { installationId?: string; sessionId?: string };
  return (
    c.installationId ??
    c.sessionId ??
    `${Platform.OS}-${Device.modelName ?? "device"}-${Device.osBuildId ?? "unknown"}`
  );
}

export function buildDeviceLabel(): string {
  const model = Device.modelName ?? (Platform.OS === "ios" ? "iPhone" : "Android device");
  const appName = Constants.expoConfig?.name ?? "NetQwix";
  return sanitizeHttpHeaderValue(`${model} - ${appName}`);
}

/** Cached so request interceptors stay sync. */
let cachedNetworkType = "";
NetInfo.addEventListener((state) => {
  const t = String(state.type || "").toLowerCase();
  cachedNetworkType =
    t === "wifi" || t === "cellular" || t === "ethernet" || t === "vpn" || t === "unknown"
      ? t
      : t || "";
});
void NetInfo.fetch().then((state) => {
  const t = String(state.type || "").toLowerCase();
  if (t) cachedNetworkType = t;
});

function screenHeader(): string {
  const { width, height } = Dimensions.get("window");
  return `${Math.round(width)}x${Math.round(height)}`;
}

export type ClientSessionHeaderOptions = {
  /**
   * Include screen / timezone / network. Use for login, refresh, and session
   * register so Active Sessions stays rich. Default lean for every API call.
   */
  rich?: boolean;
};

/** Lean headers for normal API traffic (stored fields are already pruned server-side). */
export function getLeanClientSessionHeaders(): Record<string, string> {
  const platform = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
  return {
    "X-NQ-Client": "mobile",
    "X-NQ-Platform": platform,
    "X-NQ-Device-Label": buildDeviceLabel(),
    "X-NQ-Device-Id": sanitizeHttpHeaderValue(stableDeviceId()),
    "X-NQ-App-Version": sanitizeHttpHeaderValue(String(Constants.expoConfig?.version ?? "")),
  };
}

/** Rich headers for auth / session create only. */
export function getRichClientSessionHeaders(): Record<string, string> {
  const headers = getLeanClientSessionHeaders();
  headers["X-NQ-Screen"] = sanitizeHttpHeaderValue(screenHeader());
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) headers["X-NQ-Timezone"] = sanitizeHttpHeaderValue(tz);
  } catch {
    /* ignore */
  }
  if (cachedNetworkType) {
    headers["X-NQ-Network"] = sanitizeHttpHeaderValue(cachedNetworkType);
  }
  return headers;
}

/**
 * Headers sent on auth + API calls so the backend can label login sessions.
 * Default is lean; pass `{ rich: true }` for login / refresh / session register.
 */
export function getClientSessionHeaders(
  opts: ClientSessionHeaderOptions = {}
): Record<string, string> {
  return opts.rich ? getRichClientSessionHeaders() : getLeanClientSessionHeaders();
}
