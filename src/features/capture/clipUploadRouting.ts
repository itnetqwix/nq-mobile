import {
  SHARE_BACKEND_NEW_USERS,
  SHARE_EMAIL,
  SHARE_FRIENDS,
  SHARE_MY_CLIPS,
  type ClipShareTargetWire,
} from "./clipUploadShareTarget";

/** After upload, refresh the uploader's locker list only when a clip was saved there. */
export function shouldRefreshUploaderLocker(args: {
  uploadForFriend?: boolean;
  shareTarget: ClipShareTargetWire;
}): boolean {
  if (args.uploadForFriend) return false;
  if (args.shareTarget === SHARE_EMAIL) return false;
  return true;
}

/** AI tagging applies to clips in the uploader's locker (my clips + share-with-friends copy). */
export function shouldTagClipAfterUpload(args: {
  uploadForFriend?: boolean;
  shareTarget: ClipShareTargetWire;
}): boolean {
  return shouldRefreshUploaderLocker(args);
}

export function confirmEndpointUsesFriendUpload(targetUserId?: string): boolean {
  return !!targetUserId?.trim();
}

export function parseShareEmails(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

export function shouldRefreshUploaderLockerFromWire(args: {
  targetUserId?: string;
  shareOptionsType: string;
}): boolean {
  if (args.targetUserId?.trim()) return false;
  if (args.shareOptionsType === SHARE_BACKEND_NEW_USERS) return false;
  return true;
}

/** True when upload targets friends / email invite / upload-for-friend — one batched notify email. */
export function shouldNotifyClipShareEmails(args: {
  uploadForFriend?: boolean;
  shareTarget?: ClipShareTargetWire;
  targetUserId?: string;
  shareOptionsType?: string;
}): boolean {
  if (args.uploadForFriend || args.targetUserId?.trim()) return true;
  if (args.shareTarget === SHARE_FRIENDS || args.shareTarget === SHARE_EMAIL) return true;
  if (args.shareOptionsType === SHARE_FRIENDS || args.shareOptionsType === SHARE_BACKEND_NEW_USERS) {
    return true;
  }
  return false;
}

export function buildShareOptionsForUpload(args: {
  uploadForFriend?: boolean;
  shareTarget: ClipShareTargetWire;
  friendIds: string[];
  emails: string[];
}):
  | { type: typeof SHARE_MY_CLIPS }
  | { type: typeof SHARE_FRIENDS; friends: string[] }
  | { type: typeof SHARE_BACKEND_NEW_USERS; emails: string[] } {
  if (args.uploadForFriend) {
    return { type: SHARE_MY_CLIPS };
  }
  if (args.shareTarget === SHARE_FRIENDS) {
    return { type: SHARE_FRIENDS, friends: args.friendIds };
  }
  if (args.shareTarget === SHARE_EMAIL) {
    return { type: SHARE_BACKEND_NEW_USERS, emails: args.emails };
  }
  return { type: SHARE_MY_CLIPS };
}
