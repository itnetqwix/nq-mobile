import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Alert, Platform } from "react-native";
import { MAX_CLIP_FILE_BYTES } from "../../lib/storageLimits";
import {
  describeRejectedCaptureVideo,
  summarizeClipIssues,
} from "./clipVideoMime";

export type PickedCaptureVideo = ImagePicker.ImagePickerAsset;

const MAX_IMPORT_VIDEOS = 20;

function asPickerAsset(asset: {
  uri: string;
  mimeType?: string | null;
  name?: string | null;
  size?: number | null;
}): PickedCaptureVideo {
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? undefined,
    fileName: asset.name ?? undefined,
    fileSize: asset.size ?? undefined,
  } as PickedCaptureVideo;
}

export async function pickVideosFromPhotoLibrary(
  opts?: { multiple?: boolean }
): Promise<PickedCaptureVideo[]> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== "granted") {
    Alert.alert(
      "Photo library access",
      "Allow photo library access to import a video from your device."
    );
    return [];
  }

  const multiple = opts?.multiple !== false;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    videoMaxDuration: 300,
    quality: 1,
    allowsMultipleSelection: multiple,
    selectionLimit: multiple ? MAX_IMPORT_VIDEOS : 1,
  });

  if (result.canceled || !result.assets?.length) return [];
  return keepAllowedVideos(result.assets.slice(0, MAX_IMPORT_VIDEOS));
}

function keepAllowedVideos(assets: PickedCaptureVideo[]): PickedCaptureVideo[] {
  const accepted: PickedCaptureVideo[] = [];
  const issues: Array<{ name: string; message: string }> = [];
  for (const asset of assets) {
    const name = asset.fileName || "Video";
    const reason = describeRejectedCaptureVideo({
      mimeType: asset.mimeType,
      fileName: asset.fileName,
      fileSizeBytes: asset.fileSize,
      maxBytes: MAX_CLIP_FILE_BYTES,
    });
    if (reason) issues.push({ name, message: reason });
    else accepted.push(asset);
  }
  if (issues.length) {
    Alert.alert("Some videos cannot be used", summarizeClipIssues(issues));
  }
  return accepted;
}

/** @deprecated Prefer pickVideosFromPhotoLibrary — kept for one-shot callers. */
export async function pickVideoFromPhotoLibrary(): Promise<PickedCaptureVideo | null> {
  const rows = await pickVideosFromPhotoLibrary({ multiple: false });
  return rows[0] ?? null;
}

export async function pickVideosFromFiles(
  opts?: { multiple?: boolean }
): Promise<PickedCaptureVideo[]> {
  const multiple = opts?.multiple !== false;
  const result = await DocumentPicker.getDocumentAsync({
    type: "video/*",
    copyToCacheDirectory: true,
    multiple,
  });

  if (result.canceled || !result.assets?.length) return [];
  return keepAllowedVideos(
    result.assets.slice(0, MAX_IMPORT_VIDEOS).map(asPickerAsset)
  );
}

/** @deprecated Prefer pickVideosFromFiles. */
export async function pickVideoFromFiles(): Promise<PickedCaptureVideo | null> {
  const rows = await pickVideosFromFiles({ multiple: false });
  return rows[0] ?? null;
}

export function promptImportCapturedVideos(
  onPicked: (assets: PickedCaptureVideo[]) => void
): void {
  Alert.alert(
    "Import videos",
    Platform.OS === "ios"
      ? "Choose one or more videos from your photo library or browse iCloud Drive and other file sources."
      : "Choose one or more videos from your gallery or browse Google Drive and other file apps.",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Photo library",
        onPress: () => {
          void (async () => {
            const assets = await pickVideosFromPhotoLibrary({ multiple: true });
            if (assets.length) onPicked(assets);
          })();
        },
      },
      {
        text: Platform.OS === "ios" ? "Browse files" : "Files / Drive",
        onPress: () => {
          void (async () => {
            const assets = await pickVideosFromFiles({ multiple: true });
            if (assets.length) onPicked(assets);
          })();
        },
      },
    ]
  );
}

/** @deprecated Prefer promptImportCapturedVideos. */
export function promptImportCapturedVideo(
  onPicked: (asset: PickedCaptureVideo) => void
): void {
  promptImportCapturedVideos((assets) => {
    if (assets[0]) onPicked(assets[0]);
  });
}
