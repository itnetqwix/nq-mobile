import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { AccountType } from "../../../constants/accountType";
import { getCurrentUser, resolveAccountType } from "../api/authApi";

/**
 * Asks for an upload URL and sends the bytes.
 *
 * The server records the new file name as soon as it hands out the URL, so if the bytes never
 * arrive the account would point at a missing file. The previous value is put back in that case.
 * Best effort: a restricted account may not be allowed to, and newer servers restore it later anyway.
 */
export async function sendProfilePhoto(blob: Blob, mimeType: string): Promise<void> {
  const before = await getCurrentUser().catch(() => null);
  try {
    const signRes = await apiClient.put("/common/update-profile-picture", {
      fileType: mimeType,
      fileSizeBytes: blob.size,
    });
    const presignedUrl: string | undefined = signRes.data?.url ?? signRes.data?.data?.url;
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
  } catch (error) {
    if (before) {
      const route =
        resolveAccountType(before) === AccountType.TRAINER
          ? API_ROUTES.trainer.profile
          : API_ROUTES.trainee.profile;
      await apiClient
        .put(route, { profile_picture: before.profile_picture ?? null })
        .catch(() => undefined);
    }
    throw error;
  }
}
