import * as FileSystem from "expo-file-system/legacy";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

/**
 * Open a PDF with the OS viewer / share sheet / in-app browser.
 * Android: content:// → Share sheet (Linking often fails for content://)
 * iOS: Share sheet with file://
 * https: Chrome Custom Tabs / SFSafariViewController (native PDF paint)
 */
export async function openPdfWithSystemFallback(
  localUri: string | null,
  accessUrl: string | null,
  fallbackUri: string,
  fileUri?: string | null
): Promise<boolean> {
  const preferredLocal = fileUri || localUri;

  if (preferredLocal || localUri) {
    try {
      if (Platform.OS === "android") {
        let contentUrl = localUri ?? preferredLocal!;
        if (contentUrl.startsWith("file://")) {
          contentUrl = await FileSystem.getContentUriAsync(
            preferredLocal?.startsWith("file://") ? preferredLocal : contentUrl
          );
        }
        // Share sheet reliably offers Drive / PDF viewers; Linking.canOpenURL(content://) is often false.
        try {
          await Share.share({
            title: "Game plan PDF",
            message: "Open PDF",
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
        await Share.share({ url: iosUrl });
        return true;
      }
    } catch {
      /* fall through to remote URL */
    }
  }

  const target = accessUrl ?? fallbackUri;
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
