import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { unwrapApiData } from "../../lib/http/unwrapApiData";

export async function fetchWaitlistJoined(trainerId: string): Promise<boolean> {
  const res = await apiClient.get(API_ROUTES.waitlist.trainer(trainerId));
  return unwrapApiData<{ joined: boolean }>(res)?.joined ?? false;
}

export async function setWaitlistJoined(trainerId: string, join: boolean): Promise<boolean> {
  const url = API_ROUTES.waitlist.trainer(trainerId);
  const res = join ? await apiClient.post(url) : await apiClient.delete(url);
  return unwrapApiData<{ joined: boolean }>(res)?.joined ?? join;
}
