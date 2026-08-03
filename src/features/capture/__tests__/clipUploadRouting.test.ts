import {
  buildShareOptionsForUpload,
  confirmEndpointUsesFriendUpload,
  parseShareEmails,
  shouldNotifyClipShareEmails,
  shouldRefreshUploaderLocker,
  shouldRefreshUploaderLockerFromWire,
  shouldTagClipAfterUpload,
} from "../clipUploadRouting";
import {
  SHARE_BACKEND_NEW_USERS,
  SHARE_EMAIL,
  SHARE_FRIENDS,
  SHARE_MY_CLIPS,
} from "../clipUploadShareTarget";

describe("clipUploadRouting", () => {
  it("friend upload uses upload-for-friend endpoint", () => {
    expect(confirmEndpointUsesFriendUpload("friend-id")).toBe(true);
    expect(confirmEndpointUsesFriendUpload(undefined)).toBe(false);
  });

  it("upload-for-friend does not refresh uploader locker or run AI tag", () => {
    expect(
      shouldRefreshUploaderLocker({ uploadForFriend: true, shareTarget: SHARE_MY_CLIPS })
    ).toBe(false);
    expect(
      shouldTagClipAfterUpload({ uploadForFriend: true, shareTarget: SHARE_MY_CLIPS })
    ).toBe(false);
  });

  it("email share does not save to uploader locker", () => {
    expect(
      shouldRefreshUploaderLocker({ shareTarget: SHARE_EMAIL })
    ).toBe(false);
    expect(
      buildShareOptionsForUpload({
        shareTarget: SHARE_EMAIL,
        friendIds: [],
        emails: ["new@example.com"],
      })
    ).toEqual({ type: SHARE_BACKEND_NEW_USERS, emails: ["new@example.com"] });
  });

  it("share-with-friends keeps a copy in uploader locker", () => {
    expect(shouldRefreshUploaderLocker({ shareTarget: SHARE_FRIENDS })).toBe(true);
    expect(
      buildShareOptionsForUpload({
        shareTarget: SHARE_FRIENDS,
        friendIds: ["f1"],
        emails: [],
      })
    ).toEqual({ type: SHARE_FRIENDS, friends: ["f1"] });
  });

  it("my-clips upload refreshes uploader locker", () => {
    expect(shouldRefreshUploaderLocker({ shareTarget: SHARE_MY_CLIPS })).toBe(true);
  });

  it("parseShareEmails normalizes and validates addresses", () => {
    expect(parseShareEmails("  A@B.com , bad, c@d.co ")).toEqual(["a@b.com", "c@d.co"]);
    expect(parseShareEmails("not-an-email")).toEqual([]);
  });

  it("offline queue refresh follows wire share options", () => {
    expect(
      shouldRefreshUploaderLockerFromWire({
        targetUserId: "friend-1",
        shareOptionsType: SHARE_MY_CLIPS,
      })
    ).toBe(false);
    expect(
      shouldRefreshUploaderLockerFromWire({
        shareOptionsType: SHARE_BACKEND_NEW_USERS,
      })
    ).toBe(false);
    expect(
      shouldRefreshUploaderLockerFromWire({
        shareOptionsType: SHARE_FRIENDS,
      })
    ).toBe(true);
  });

  it("friend / email / upload-for-friend trigger batched share-email notify", () => {
    expect(
      shouldNotifyClipShareEmails({ uploadForFriend: true, shareTarget: SHARE_MY_CLIPS })
    ).toBe(true);
    expect(shouldNotifyClipShareEmails({ shareTarget: SHARE_FRIENDS })).toBe(true);
    expect(shouldNotifyClipShareEmails({ shareTarget: SHARE_EMAIL })).toBe(true);
    expect(shouldNotifyClipShareEmails({ shareTarget: SHARE_MY_CLIPS })).toBe(false);
  });
});
