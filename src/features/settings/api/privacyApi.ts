import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import {
  DEFAULT_PROFILE_VISIBILITY,
  readFriendContentSettings,
  readProfileVisibility,
  type FriendContentSettings,
  type ProfileVisibility,
} from "../lib/settingsReaders";

export {
  DEFAULT_PROFILE_VISIBILITY,
  readFriendContentSettings,
  readProfileVisibility,
  type FriendContentSettings,
  type ProfileVisibility,
};

export type BlockedUser = {
  _id: string;
  fullname?: string;
  fullName?: string;
  email?: string;
  profile_picture?: string;
  blocked_at?: string;
  reason?: string;
};

function unwrapList<T>(res: { data: unknown }): T[] {
  const body = res.data as { data?: unknown; result?: unknown } | undefined;
  const raw = body?.data ?? body?.result ?? (Array.isArray(res.data) ? res.data : null);
  return Array.isArray(raw) ? (raw as T[]) : [];
}

export async function fetchBlockedUsers(): Promise<BlockedUser[]> {
  const res = await apiClient.get(API_ROUTES.user.blockedUsers);
  return unwrapList<BlockedUser>(res);
}

export async function blockUserById(userId: string, reason?: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.blockUser, { userId, reason });
}

export async function reportUserById(userId: string, reason: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.reportUser, { userId, reason });
}

export type ReportContentType = "chat_message" | "profile" | "review" | "clip";

/** Report a person, optionally pointing at the specific content (message, profile, review, clip). */
export async function reportContentById(input: {
  userId: string;
  reason: string;
  content?: { type: ReportContentType; id?: string; conversationId?: string };
}): Promise<void> {
  await apiClient.post(API_ROUTES.user.reportUser, {
    userId: input.userId,
    reason: input.reason,
    ...(input.content
      ? {
          contentType: input.content.type,
          contentId: input.content.id,
          conversationId: input.content.conversationId,
        }
      : {}),
  });
}

export async function unblockUserById(userId: string): Promise<void> {
  /**
   * Send the userId in both body and query string — different backend
   * controllers accept different conventions and this keeps the client
   * forward-compatible.
   */
  await apiClient.post(
    `${API_ROUTES.user.unblockUser}?userId=${encodeURIComponent(userId)}`,
    { userId }
  );
}

/* ── Friend content sharing ─────────────────────────────────────────────── */

export async function updateFriendContentSettings(
  patch: Partial<Pick<FriendContentSettings, "allow_friends_view_my_clips" | "allow_friends_upload_to_me">>
): Promise<FriendContentSettings> {
  const res = await apiClient.patch(API_ROUTES.user.friendContentSettings, patch);
  const body = res.data as { data?: FriendContentSettings };
  return body.data ?? (res.data as FriendContentSettings);
}

export async function updatePerFriendContentSettings(
  friendId: string,
  patch: { allow_view_clips?: boolean; allow_upload?: boolean }
): Promise<FriendContentSettings> {
  const res = await apiClient.patch(API_ROUTES.user.perFriendContentSettings(friendId), patch);
  const body = res.data as { data?: FriendContentSettings };
  return body.data ?? (res.data as FriendContentSettings);
}

/* ── Profile visibility ─────────────────────────────────────────────────── */

export async function updateProfileVisibility(
  patch: Partial<ProfileVisibility>
): Promise<ProfileVisibility> {
  const res = await apiClient.patch(API_ROUTES.user.updateProfileVisibility, patch);
  const body = (res.data as { data?: ProfileVisibility } | undefined)?.data;
  return body ?? { ...DEFAULT_PROFILE_VISIBILITY, ...patch };
}

/* ── Data export ────────────────────────────────────────────────────────── */

export type DataExportStatus = {
  state: "idle" | "queued" | "processing" | "ready" | "failed";
  requested_at?: string;
  ready_at?: string;
  expires_at?: string;
  download_url?: string;
  error?: string;
  counts?: {
    bookings?: number;
    messages?: number;
    transactions?: number;
  };
};

export type DataExportBundle = {
  profile?: Record<string, unknown>;
  bookings?: unknown[];
  messages?: unknown[];
  transactions?: unknown[];
};

export type DataExportResult = DataExportStatus & {
  bundle?: DataExportBundle;
};

export async function requestDataExport(
  scope: "all" | "messages" | "bookings" = "all"
): Promise<DataExportResult> {
  const res = await apiClient.post(API_ROUTES.user.requestDataExport, { scope });
  const body = (res.data as { data?: DataExportResult } | undefined)?.data;
  return body ?? { state: "ready", requested_at: new Date().toISOString() };
}

export async function fetchDataExportStatus(): Promise<DataExportStatus> {
  const res = await apiClient.get(API_ROUTES.user.dataExportStatus);
  const body = (res.data as { data?: DataExportStatus } | undefined)?.data;
  return body ?? { state: "idle" };
}

/* ── Two-factor (trainers) ──────────────────────────────────────────────── */

export type TwoFactorStatus = {
  enabled: boolean;
  /** Only `totp` is asked for at sign-in; `email` / `sms` are older enrolments that are not. */
  method?: "email" | "sms" | "totp";
  /** Number of trusted devices the trainer can sign in from without OTP. */
  trustedDeviceCount?: number;
  /** Last successful 2FA event — surfaced as a reassurance string. */
  lastVerifiedAt?: string;
};

export async function fetchTwoFactorStatus(): Promise<TwoFactorStatus> {
  const res = await apiClient.get(API_ROUTES.user.twoFactorStatus);
  const body = (res.data as { data?: TwoFactorStatus } | undefined)?.data;
  return body ?? { enabled: false };
}

/** Start authenticator-app setup: a secret for the member to add to their app. */
export async function beginAuthenticatorSetup(): Promise<{ secret: string; otpauthUrl: string }> {
  const res = await apiClient.post(API_ROUTES.user.twoFactorTotpSetup, {});
  return (res.data as { data: { secret: string; otpauthUrl: string } }).data;
}

/** Finish setup with a first code. The recovery codes are only ever returned here. */
export async function confirmAuthenticatorSetup(code: string): Promise<{ recoveryCodes: string[] }> {
  const res = await apiClient.post(API_ROUTES.user.twoFactorTotpConfirm, { code });
  return (res.data as { data: { recoveryCodes: string[] } }).data;
}

/** `code` (authenticator or recovery) is required when authenticator-app 2FA is on. */
export async function disableTwoFactor(code?: string): Promise<void> {
  await apiClient.post(API_ROUTES.user.twoFactorDisable, code ? { code } : {});
}

export type TrustedDevice = {
  id: string;
  label: string;
  /** Last sign-in ISO timestamp from this device. */
  lastSeenAt?: string;
  /** Approximate location (IP geolocation). */
  location?: string;
  /** Marker for the device that's making the request. */
  current?: boolean;
};

export async function fetchTrustedDevices(): Promise<TrustedDevice[]> {
  const res = await apiClient.get(API_ROUTES.user.twoFactorTrustedDevices);
  return unwrapList<TrustedDevice>(res);
}

export async function revokeTrustedDevice(id: string): Promise<void> {
  await apiClient.delete(API_ROUTES.user.twoFactorRevokeTrustedDevice(id));
}
