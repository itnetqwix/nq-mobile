import * as ImagePicker from "expo-image-picker";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { apiClient } from "../../../api/client";
import { bumpAvatarCacheBust } from "../../../lib/avatarCacheBust";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { isProfileImageTooLarge } from "../../../lib/profileImage";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../auth/context/AuthContext";

type Options = {
  /** ImagePicker quality 0–1. Default 0.8. */
  quality?: number;
  /** Called after a successful upload + user refresh. */
  onSuccess?: () => void;
  /** Prefer inline error over Alert (e.g. verification screen). */
  onError?: (message: string) => void;
};

/**
 * Shared pick → crop → sign → S3 PUT → refreshUser flow for profile photos.
 * Used by Edit Profile, locker avatar tap, and verification face screen.
 */
export function useProfilePictureUpload(options: Options = {}) {
  const { quality = 0.8, onSuccess, onError } = options;
  const { t } = useAppTranslation();
  const { refreshUser } = useAuth();
  const [uploading, setUploading] = useState(false);
  /** Local file URI shown immediately after pick — cleared once server refresh succeeds. */
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);

  const pickAndUpload = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(t("profile.permissionTitle"), t("profile.permissionLibrary"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;

    const asset = result.assets[0];
    const mimeType = asset.mimeType ?? "image/jpeg";

    if (isProfileImageTooLarge(asset.fileSize)) {
      Alert.alert(t("profile.photoTooLargeTitle"), t("profile.photoTooLargeBody"));
      return;
    }

    setUploading(true);
    setLocalAvatar(asset.uri);
    try {
      const imageRes = await fetch(asset.uri);
      const blob = await imageRes.blob();
      if (isProfileImageTooLarge(blob.size)) {
        Alert.alert(t("profile.photoTooLargeTitle"), t("profile.photoTooLargeBody"));
        setLocalAvatar(null);
        return;
      }

      const signRes = await apiClient.put("/common/update-profile-picture", {
        fileType: mimeType,
        fileSizeBytes: blob.size,
      });
      const presignedUrl: string | undefined =
        signRes.data?.url ?? signRes.data?.data?.url;
      if (!presignedUrl) {
        throw new Error("Server did not return an upload URL.");
      }

      const s3Res = await fetch(presignedUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType },
        body: blob,
      });
      if (!s3Res.ok) {
        throw new Error(`S3 upload failed (${s3Res.status})`);
      }

      await refreshUser();
      bumpAvatarCacheBust();
      setLocalAvatar(null);
      onSuccess?.();
    } catch (e) {
      setLocalAvatar(null);
      const message = getApiErrorMessage(e, t("profile.uploadFailedBody"));
      if (onError) {
        onError(message);
      } else {
        Alert.alert(t("profile.uploadFailedTitle"), message);
      }
    } finally {
      setUploading(false);
    }
  }, [onError, onSuccess, quality, refreshUser, t]);

  return {
    pickAndUpload,
    uploading,
    localAvatar,
    setLocalAvatar,
  };
}
