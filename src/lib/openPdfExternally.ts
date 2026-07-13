import * as FileSystem from "expo-file-system/legacy";
import { Linking, Platform, Share } from "react-native";

/**
 * Open a PDF with the OS viewer / share sheet.
 * Android: content:// → Linking (PDF app) → Share fallback
 * iOS: Share sheet with file:// (Quick Look / Books / Files)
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
          contentUrl = await FileSystem.getContentUriAsync(contentUrl);
        }
        try {
          const can = await Linking.canOpenURL(contentUrl);
          if (can) {
            await Linking.openURL(contentUrl);
            return true;
          }
        } catch {
          /* Share below */
        }
        await Share.share({ message: contentUrl, url: contentUrl });
        return true;
      }

      // iOS — Share with file URL opens Quick Look / Apps that handle PDFs.
      const iosUrl =
        (preferredLocal && preferredLocal.startsWith("file://")
          ? preferredLocal
          : localUri) || preferredLocal!;
      await Share.share({ url: iosUrl });
      return true;
    } catch {
      /* fall through to remote URL */
    }
  }

  const target = accessUrl ?? fallbackUri;
  if (!target || target.startsWith("file://") || target.startsWith("content://")) {
    return false;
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
