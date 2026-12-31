import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";

export type EducationResourceType = "video" | "pdf" | "link";

export type EducationResource = {
  _id: string;
  title: string;
  description: string;
  type: EducationResourceType;
  url: string;
  thumbnailUrl: string | null;
  category: string;
  order: number;
};

/** GET /education/resources → { status, data: EducationResource[] } (every published item for the caller's role). */
export async function fetchEducationResources(): Promise<EducationResource[]> {
  const { data } = await apiClient.get(API_ROUTES.education.resources);
  const rows = (data as { data?: unknown })?.data;
  return Array.isArray(rows) ? (rows as EducationResource[]) : [];
}
