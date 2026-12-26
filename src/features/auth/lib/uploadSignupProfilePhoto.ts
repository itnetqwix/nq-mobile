import { bumpAvatarCacheBust } from "../../../lib/avatarCacheBust";
import { isProfileImageTooLarge } from "../../../lib/profileImage";
import { sendProfilePhoto } from "./sendProfilePhoto";

/**
 * Upload a locally picked profile photo after signup session is established.
 * Same upload as `useProfilePictureUpload`.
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

  await sendProfilePhoto(blob, mimeType);
  bumpAvatarCacheBust();
}
