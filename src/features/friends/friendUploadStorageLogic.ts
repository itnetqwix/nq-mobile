export type FriendUploadStorageInfo = {
  planId: string;
  planLabel: string;
  quotaBytes: number;
  usedBytes: number;
  availableBytes: number;
  isFull: boolean;
};

export function wouldExceedFriendStorage(
  storage: Pick<FriendUploadStorageInfo, "usedBytes" | "quotaBytes">,
  additionalBytes: number
): boolean {
  if (additionalBytes <= 0) return false;
  return storage.usedBytes + additionalBytes > storage.quotaBytes;
}

export function friendStorageUsagePercent(
  storage: Pick<FriendUploadStorageInfo, "usedBytes" | "quotaBytes">
): number {
  if (storage.quotaBytes <= 0) return 100;
  return Math.min(100, Math.round((storage.usedBytes / storage.quotaBytes) * 100));
}
