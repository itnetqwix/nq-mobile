import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";
import type { EducationResource } from "../api/educationApi";
import { isOpenableEducationUrl } from "./groupEducationResources";

/**
 * Opens a library item. PDFs, videos and links all go to the in-app browser (it renders PDFs and
 * plays hosted video), falling back to the system handler. Returns false when nothing could open.
 */
export async function openEducationResource(item: Pick<EducationResource, "url">): Promise<boolean> {
  const url = String(item.url ?? "").trim();
  if (!isOpenableEducationUrl(url)) return false;
  try {
    await WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
    });
    return true;
  } catch {
    /* fall through to Linking */
  }
  try {
    if (!(await Linking.canOpenURL(url))) return false;
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
