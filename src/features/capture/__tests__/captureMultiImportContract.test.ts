/**
 * Multi capture import / batch share contract for mobile QA.
 */
import fs from "fs";
import path from "path";

const root = path.join(__dirname, "..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("capture multi-video share contract", () => {
  it("photo library and files import allow multiple selection", () => {
    const pick = read("pickCapturedVideo.ts");
    expect(pick).toContain("allowsMultipleSelection");
    expect(pick).toContain("multiple: true");
    expect(pick).toContain("MAX_IMPORT_VIDEOS");
    expect(pick).toContain("promptImportCapturedVideos");
  });

  it("capture library multi-import saves multiple drafts", () => {
    const lib = read("screens/CapturedLibraryScreen.tsx");
    expect(lib).toContain("promptImportCapturedVideos");
    expect(lib).toContain("assets.length === 1");
    expect(lib).toMatch(/for \(let i = 0; i < assets\.length/);
  });

  it("upload modal batches multiple videos and multi-friend select", () => {
    const modal = read(
      path.join("..", "dashboard", "components", "locker", "ClipUploadModal.tsx")
    );
    expect(modal).toContain("allowsMultipleSelection: true");
    expect(modal).toContain("uploadCapturedClipsBatch");
    expect(modal).toContain("prev.includes(friendId) ? prev.filter");
    expect(modal).toContain("notifyClipShareEmails");
  });

  it("share options wire Friends + emails correctly", () => {
    const routing = read("clipUploadRouting.ts");
    expect(routing).toContain('type: SHARE_FRIENDS');
    expect(routing).toContain("friends: args.friendIds");
    expect(routing).toContain("SHARE_BACKEND_NEW_USERS");
  });
});
