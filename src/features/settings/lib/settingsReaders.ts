/**
 * Pure settings readers — kept free of apiClient so Jest can unit-test them
 * without loading react-native.
 */

export type FriendContentSettings = {
  allow_friends_view_my_clips: boolean;
  allow_friends_upload_to_me: boolean;
  per_friend_overrides?: {
    friend_id: string;
    allow_view_clips?: boolean;
    allow_upload?: boolean;
  }[];
};

export function readFriendContentSettings(
  user: Record<string, unknown> | null
): FriendContentSettings {
  const raw = (user?.friend_content_settings ?? {}) as Partial<FriendContentSettings>;
  return {
    allow_friends_view_my_clips: raw.allow_friends_view_my_clips !== false,
    allow_friends_upload_to_me: raw.allow_friends_upload_to_me !== false,
    per_friend_overrides: raw.per_friend_overrides ?? [],
  };
}

export type ProfileVisibility = {
  show_last_active: boolean;
  show_in_community_search: boolean;
  allow_message_requests_from_non_friends: boolean;
  show_online_status: boolean;
};

export const DEFAULT_PROFILE_VISIBILITY: ProfileVisibility = {
  show_last_active: true,
  show_in_community_search: true,
  allow_message_requests_from_non_friends: true,
  show_online_status: true,
};

export function readProfileVisibility(user: Record<string, unknown> | null): ProfileVisibility {
  const raw = (user?.privacy_visibility ?? {}) as Partial<ProfileVisibility>;
  return {
    show_last_active: raw.show_last_active ?? DEFAULT_PROFILE_VISIBILITY.show_last_active,
    show_in_community_search:
      raw.show_in_community_search ?? DEFAULT_PROFILE_VISIBILITY.show_in_community_search,
    allow_message_requests_from_non_friends:
      raw.allow_message_requests_from_non_friends ??
      DEFAULT_PROFILE_VISIBILITY.allow_message_requests_from_non_friends,
    show_online_status: raw.show_online_status ?? DEFAULT_PROFILE_VISIBILITY.show_online_status,
  };
}

export type BookingReminderCadence = "standard" | "minimal" | "aggressive" | "off";

export type UserNotificationPrefs = {
  promotional: { email: boolean; sms: boolean };
  transactional: { email: boolean; sms: boolean };
  bookingReminderCadence: BookingReminderCadence;
};

/** Defaults email/SMS on unless explicitly false; cadence defaults to standard. */
export function readNotificationPrefs(
  user: Record<string, unknown> | null
): UserNotificationPrefs {
  const n = (user?.notifications ?? {}) as Partial<UserNotificationPrefs>;
  return {
    promotional: {
      email: n.promotional?.email !== false,
      sms: n.promotional?.sms !== false,
    },
    transactional: {
      email: n.transactional?.email !== false,
      sms: n.transactional?.sms !== false,
    },
    bookingReminderCadence: n.bookingReminderCadence ?? "standard",
  };
}
