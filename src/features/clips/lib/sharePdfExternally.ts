import { Alert, Platform, Share } from "react-native";
import { WEB_APP_ORIGIN } from "../../../config/env";
import { gamePlanShareUrl, publicPdfShareUrl } from "../../../lib/publicPdfShareUrl";

export async function sharePdfExternally(params: {
  title: string;
  /** Report / game-plan id → https://netqwix.com/game-plans/{id} */
  planId?: string | null;
  /** Stored key or any https/S3 URL — rewritten to data.netqwix.com */
  pdfUriOrKey?: string | null;
  /** Local file:// for iOS share sheet attachment */
  localFileUri?: string | null;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const pretty =
    (params.planId ? gamePlanShareUrl(params.planId, WEB_APP_ORIGIN) : null) ||
    publicPdfShareUrl(params.pdfUriOrKey);
  const title = params.title.trim() || "Game plan PDF";
  const message = pretty
    ? params.t("locker.externalPdfShareMessage", {
        defaultValue: "Check out this game plan on NetQwix: {{title}}\n{{link}}",
        title,
        link: pretty,
      })
    : title;

  try {
    if (Platform.OS === "ios" && params.localFileUri?.startsWith("file://")) {
      await Share.share({
        title,
        message: pretty ? message : title,
        url: pretty || params.localFileUri,
      });
      return;
    }
    // Android + others: put the https link in `message` (WhatsApp ignores `url` often).
    await Share.share({
      title,
      message,
      ...(pretty ? { url: pretty } : {}),
    });
  } catch {
    Alert.alert(
      params.t("locker.shareFailedTitle", { defaultValue: "Share failed" }),
      message
    );
  }
}
