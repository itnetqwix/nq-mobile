import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("practice session studio", () => {
  it("trainer studio reuses live-lesson chrome + media-anchored annotation", () => {
    const studio = read("PracticeStudio.tsx");
    expect(studio).toContain("AnnotationLayer");
    expect(studio).toContain("AnnotationToolbar");
    expect(studio).toContain("ActionButtons");
    expect(studio).toContain("TimeRemaining");
    expect(studio).toContain("useChatRoomChrome");
    expect(studio).toContain("MeetingTrainerOverflowMenu");
    expect(studio).toContain("PracticeClipStage");
    expect(studio).toContain("takeScreenshot");
    expect(studio).toContain("exportPracticePdf");
    expect(studio).toContain("lockMode");
    expect(studio).not.toContain("clipPaneSwitcher");
  });

  it("PracticeSessionScreen opens studio for trainers", () => {
    const screen = read(
      path.join("..", "dashboard", "screens", "PracticeSessionScreen.tsx")
    );
    expect(screen).toContain("PracticeStudio");
    expect(screen).toContain("AccountType.TRAINER");
    expect(screen).not.toContain("availableNow");
    expect(screen).not.toContain("comingSoon");
  });

  it("landing explains live-lesson trainer controls", () => {
    const guide = read("PracticeTrainerGuide.tsx");
    expect(guide).toContain("Live lesson controls");
    expect(guide).toContain("Annotate");
    expect(guide).toContain("Lock clips");
    expect(guide).toContain("Screenshot");
  });

  it("clip stage uses unlocked/locked dual timelines", () => {
    const stage = read("PracticeClipStage.tsx");
    expect(stage).toContain("UnlockedDualClipStage");
    expect(stage).toContain("LockedDualClipStage");
    expect(stage).toContain("enabled={annotationArmed}");
  });
});
