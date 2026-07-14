import Constants from "expo-constants";
import { Platform } from "react-native";
import { WEB_APP_ORIGIN } from "../config/env";
import { sanitizeHttpHeaders } from "../lib/http/sanitizeHttpHeaders";

/**
 * Honest app UA for native TLS stacks.
 *
 * Spoofing Safari/Chrome while NSURLSession/OkHttp has a non-browser JA3/TLS
 * fingerprint makes Cloudflare hang POSTs (no status, until client abort).
 * GETs to the same host often still succeed — matches iOS login hangs.
 */
export function browserLikeUserAgent(): string {
  const ver = String(Constants.expoConfig?.version ?? "1.0.0");
  if (Platform.OS === "ios") {
    return `NetQwix/${ver} (iPhone; iOS; Expo)`;
  }
  if (Platform.OS === "android") {
    return `NetQwix/${ver} (Linux; Android; Expo)`;
  }
  return `NetQwix/${ver}`;
}

export function getBrowserLikeRequestHeaders(): Record<string, string> {
  return sanitizeHttpHeaders({
    Accept: "application/json, text/plain, */*",
    Origin: WEB_APP_ORIGIN,
    Referer: `${WEB_APP_ORIGIN}/`,
    "User-Agent": browserLikeUserAgent(),
  });
}
