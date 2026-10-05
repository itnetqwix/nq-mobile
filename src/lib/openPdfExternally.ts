import * as FileSystem from "expo-file-system/legacy";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

import { publicPdfShareUrl } from "./publicPdfShareUrl";

/**
 * Open a PDF with the OS viewer / share sheet / in-app browser.
 * Prefer a renamed public HTTPS link (data.netqwix.com / netqwix.com) in the
 * share message — never share bare "Open PDF" or a raw S3 URL alone.
 */
export async function openPdfWithSystemFallback(
  localUri: string | null,
  accessUrl: string | null,
  fallbackUri: string,
  fileUri?: string | null,
  options?: { title?: string; planIdShareUrl?: string | null }
): Promise<boolean> {
  const preferredLocal = fileUri || localUri;
  const title = options?.title?.trim() || "Game plan PDF";
  const shareLink =
    publicPdfShareUrl(accessUrl) ||
    publicPdfShareUrl(fallbackUri) ||
    options?.planIdShareUrl?.trim() ||
    null;
  const shareMessage = shareLink
    ? `Check out this game plan on NetQwix: ${title}\n${shareLink}`
    : title;

  if (shareLink) {
    try {
      await Share.share({
        title,
        message: shareMessage,
        url: shareLink,
      });
      return true;
    } catch {
      /* fall through to local / browser */
    }
  }

  if (preferredLocal || localUri) {
    try {
      if (Platform.OS === "android") {
        let contentUrl = localUri ?? preferredLocal!;
        if (contentUrl.startsWith("file://")) {
          contentUrl = await FileSystem.getContentUriAsync(
            preferredLocal?.startsWith("file://") ? preferredLocal : contentUrl
          );
        }
        try {
          await Share.share({
            title,
            message: shareMessage,
            url: contentUrl,
          });
          return true;
        } catch {
          /* try Linking below */
        }
        try {
          await Linking.openURL(contentUrl);
          return true;
        } catch {
          /* fall through */
        }
      } else {
        const iosUrl =
          (preferredLocal && preferredLocal.startsWith("file://")
            ? preferredLocal
            : localUri) || preferredLocal!;
        await Share.share({
          title,
          message: shareMessage,
          url: shareLink || iosUrl,
        });
        return true;
      }
    } catch {
      /* fall through to remote URL */
    }
  }

  const target = shareLink || accessUrl || fallbackUri;
  if (!target || target.startsWith("file://") || target.startsWith("content://")) {
    return false;
  }
  if (target.startsWith("http://") || target.startsWith("https://")) {
    try {
      await WebBrowser.openBrowserAsync(target, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      });
      return true;
    } catch {
      /* Linking below */
    }
  }
  try {
    const can = await Linking.canOpenURL(target);
    if (!can) return false;
    await Linking.openURL(target);
    return true;
  } catch {
    return false;
  }
}
