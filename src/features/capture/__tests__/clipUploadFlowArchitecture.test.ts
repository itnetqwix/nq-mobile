/**
 * Structural smoke: locker upload routes clips to the correct destination.
 */
import fs from "fs";
import path from "path";

const srcRoot = path.join(__dirname, "..", "..", "..");
const backendRoot = path.resolve(srcRoot, "../../../Downloads/nq-backend-main/src");

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(srcRoot, rel), "utf8");
}

function readBackend(rel: string): string | null {
  const full = path.join(backendRoot, rel);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, "utf8");
}

const backendAvailable = fs.existsSync(backendRoot);

describe("locker upload flow architecture", () => {
  it("mobile routes friend uploads to upload-for-friend API", () => {
    const api = readSrc("features/home/api/homeApi.ts");
    expect(api).toContain("clipsUploadForFriend");
    expect(api).toContain("target_user_id: params.targetUserId");
  });

  it("ClipUploadModal supports friend, email, and upload-for-friend", () => {
    const modal = readSrc("features/dashboard/components/locker/ClipUploadModal.tsx");
    expect(modal).toContain("uploadForFriend");
    expect(modal).toContain("SHARE_BACKEND_NEW_USERS");
    expect(modal).toContain("targetUserId: uploadForFriend?.id");
    expect(modal).toContain("notifyClipShareEmails");
  });

  it("batches friend share emails via notify after multi-clip upload", () => {
    const api = readSrc("features/home/api/homeApi.ts");
    expect(api).toContain("notifyClipShareEmails");
    expect(api).toContain("notifyClipShareEmails");
    const routes = readSrc("config/apiRoutes.ts");
    expect(routes).toContain("notify-clip-share-emails");
  });

  it("capture library passes uploadForFriend through upload screen", () => {
    const lib = readSrc("features/capture/screens/CapturedLibraryScreen.tsx");
    const upload = readSrc("features/capture/screens/CapturedClipUploadScreen.tsx");
    expect(lib).toContain("uploadForFriend");
    expect(upload).toContain("uploadForFriend");
  });

  it("every friend picker that shares a video filters experts out", () => {
    // A picker without this leaks an expert id into the upload payload and the
    // backend only rejects it after the video has finished uploading.
    const pickers = [
      "features/friends/components/ShareClipsPanel.tsx",
      "features/dashboard/components/locker/ClipUploadModal.tsx",
      "features/clips/components/ClipShareFriendsModal.tsx",
    ];
    for (const rel of pickers) {
      expect(readSrc(rel)).toContain("canReceiveClipUploads");
    }
  });

  it("friend detail gates upload on canUpload from backend", () => {
    const screen = readSrc("features/friends/screens/FriendDetailScreen.tsx");
    expect(screen).toContain("canUpload");
    expect(screen).toContain("uploadMessage");
    expect(screen).toContain("disabled={!canUpload}");
  });

  it("ClipUploadModal supports email share storage preview", () => {
    const modal = readSrc("features/dashboard/components/locker/ClipUploadModal.tsx");
    expect(modal).toContain("fetchEmailSharePreview");
    expect(modal).toContain("assertEmailShareFitsStorage");
  });

  it("ClipUploadModal lifts the email form above the keyboard", () => {
    const modal = readSrc("features/dashboard/components/locker/ClipUploadModal.tsx");
    expect(modal).toContain("keyboardFooterLift");
    expect(modal).toContain("useAndroidKeyboardOverlap");
    expect(modal).not.toContain("KeyboardAvoidingView");
    const styles = readSrc("features/dashboard/components/locker/clipUploadStyles.ts");
    expect(styles).not.toMatch(/footer:\s*\{[^}]*position:\s*"absolute"/);
  });

  it("email share storage module calls preview API", () => {
    const api = readSrc("features/capture/emailShareStorage.ts");
    expect(api).toContain("emailSharePreview");
    expect(api).toContain("existing_user");
  });

  (backendAvailable ? it : it.skip)("backend saves friend-targeted uploads only on recipient locker", () => {
    const confirm = readBackend("modules/storage/clipConfirmService.ts");
    expect(confirm).toContain("target_user_id");
    expect(confirm).toContain("user_id: targetUserId");
    expect(confirm).toContain("uploaded_by_user_id");
    expect(confirm).toContain("canUploadToFriend");
    // Email deferred to notify-clip-share-emails (one mail per batch, not per clip)
    expect(confirm).not.toMatch(/sendRawEmail/);
  });

  (backendAvailable ? it : it.skip)("backend notify finds upload-for-friend clips by uploaded_by", () => {
    const common = readBackend("modules/common/commonService.ts")!;
    expect(common).toContain("uploaded_by_user_id: sharerId");
    expect(common).toContain("notifyClipShareEmails");
  });

  (backendAvailable ? it : it.skip)("backend email share skips uploader locker row", () => {
    const confirm = readBackend("modules/storage/clipConfirmService.ts")!;
    expect(confirm).toContain('type === SHARE_NEW_USERS');
    expect(confirm).toContain("existingUserIds");
    expect(confirm).toContain("referredUserIds");
    expect(confirm).toContain("user_id: targetUserId");
  });

  (backendAvailable ? it : it.skip)("backend presign skips uploader quota for email-share uploads", () => {
    const presign = readBackend("modules/storage/clipPresignService.ts")!;
    expect(presign).toContain("skipUploaderQuota");
    expect(presign).toContain("quotaUserId: targetUserId");
  });

  (backendAvailable ? it : it.skip)("backend exposes friend upload storage endpoint", () => {
    const routes = readBackend("modules/user/userRoutes.ts")!;
    expect(routes).toContain('"/friends/:friendId/upload-storage"');
    expect(routes).toContain("getFriendUploadStorage");
  });

  (backendAvailable ? it : it.skip)("backend email share preview endpoint exists", () => {
    const routes = readBackend("modules/storage/storageRoutes.ts")!;
    expect(routes).toContain('"/clips/email-share-preview"');
    expect(routes).toContain("emailSharePreviewHandler");
  });

  (backendAvailable ? it : it.skip)("clip share service copies into friend lockers", () => {
    const share = readBackend("modules/clips/clipShareService.ts")!;
    expect(share).toContain("shared_from_user_id");
    expect(share).toContain("shareUploadedClipsToFriends");
  });
});
