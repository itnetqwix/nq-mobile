import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";

export async function cancelFriendRequest(receiverId: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.cancelFriendRequest, { receiverId });
}

export async function removeFriend(friendId: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.removeFriend, { friendId });
}

function unwrapData<T>(res: { data: any }): T {
  const body = res.data;
  return (body?.data ?? body) as T;
}

export async function fetchFriendContent(friendId: string): Promise<any> {
  return unwrapData<any>(await apiClient.get(API_ROUTES.user.friendContent(friendId)));
}

export async function fetchFriendClips(friendId: string): Promise<any[]> {
  return unwrapData<any[]>(await apiClient.get(API_ROUTES.user.friendClips(friendId)));
}

export async function fetchFriendGamePlans(friendId: string): Promise<any[]> {
  return unwrapData<any[]>(await apiClient.get(API_ROUTES.user.friendGamePlans(friendId)));
}
