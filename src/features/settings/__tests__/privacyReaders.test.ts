import {
  DEFAULT_PROFILE_VISIBILITY,
  readFriendContentSettings,
  readNotificationPrefs,
  readProfileVisibility,
} from "../lib/settingsReaders";

describe("settings privacy + notification readers", () => {
  it("readProfileVisibility defaults when user/privacy missing", () => {
    expect(readProfileVisibility(null)).toEqual(DEFAULT_PROFILE_VISIBILITY);
    expect(readProfileVisibility({})).toEqual(DEFAULT_PROFILE_VISIBILITY);
  });

  it("readProfileVisibility merges partial patches onto defaults", () => {
    expect(
      readProfileVisibility({
        privacy_visibility: {
          show_last_active: false,
          show_online_status: false,
        },
      })
    ).toEqual({
      ...DEFAULT_PROFILE_VISIBILITY,
      show_last_active: false,
      show_online_status: false,
    });
  });

  it("readFriendContentSettings treats unset as allowed (opt-out)", () => {
    expect(readFriendContentSettings(null)).toEqual({
      allow_friends_view_my_clips: true,
      allow_friends_upload_to_me: true,
      per_friend_overrides: [],
    });
    expect(
      readFriendContentSettings({
        friend_content_settings: { allow_friends_view_my_clips: false },
      })
    ).toEqual({
      allow_friends_view_my_clips: false,
      allow_friends_upload_to_me: true,
      per_friend_overrides: [],
    });
  });

  it("readNotificationPrefs defaults promotional/transactional on", () => {
    expect(readNotificationPrefs(null)).toEqual({
      promotional: { email: true, sms: true },
      transactional: { email: true, sms: true },
      bookingReminderCadence: "standard",
    });
  });

  it("readNotificationPrefs keeps explicit opt-outs and cadence", () => {
    expect(
      readNotificationPrefs({
        notifications: {
          promotional: { email: false, sms: true },
          transactional: { email: true, sms: false },
          bookingReminderCadence: "minimal",
        },
      })
    ).toEqual({
      promotional: { email: false, sms: true },
      transactional: { email: true, sms: false },
      bookingReminderCadence: "minimal",
    });
  });
});
