import { apiClient } from "../../../api/client";
import { bumpAvatarCacheBust } from "../../../lib/avatarCacheBust";
import { isProfileImageTooLarge } from "../../../lib/profileImage";

/**
 * Upload a locally picked profile photo after signup session is established.
 * Same presign → S3 PUT path as `useProfilePictureUpload`.
 */
export async function uploadSignupProfilePhoto(opts: {
  uri: string;
  mimeType?: string;
  fileSize?: number | null;
}): Promise<void> {
  const mimeType = opts.mimeType ?? "image/jpeg";
  if (isProfileImageTooLarge(opts.fileSize ?? undefined)) {
    throw new Error("Profile photo must be 10 MB or smaller.");
  }

  const imageRes = await fetch(opts.uri);
  const blob = await imageRes.blob();
  if (isProfileImageTooLarge(blob.size)) {
    throw new Error("Profile photo must be 10 MB or smaller.");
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
  bumpAvatarCacheBust();
}
