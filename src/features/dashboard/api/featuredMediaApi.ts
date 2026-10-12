import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";

/** Presigned upload URL for a trainer's featured photo/video. */
export async function requestFeaturedUploadUrl(body: {
  filename: string;
  fileType: string;
  thumbnail: string;
  title: string;
}): Promise<any> {
  const res = await apiClient.post(API_ROUTES.common.featuredContentUploadUrl, body);
  return res.data?.data ?? res.data;
}
