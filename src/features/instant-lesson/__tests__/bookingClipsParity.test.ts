import fs from "fs";
import path from "path";
import {
  CLIP_LIMIT_MESSAGE,
  WIZARD_STEPS,
  clipsContinueLabel,
  reviewContinueLabel,
} from "../booking-wizard/constants";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("booking clips web parity", () => {
  it("instant wizard reviews before payment like web", () => {
    expect(WIZARD_STEPS).toEqual(["duration", "clips", "confirm", "payment"]);
  });

  it("uses web CTA copy", () => {
    expect(clipsContinueLabel(0)).toBe("Continue without videos");
    expect(clipsContinueLabel(1)).toBe("Continue with 1 video");
    expect(clipsContinueLabel(2)).toBe("Continue with 2 videos");
    expect(reviewContinueLabel(12.5, false)).toBe("Continue to payment · $12.50");
    expect(reviewContinueLabel(0, true)).toBe("Send free request");
    expect(CLIP_LIMIT_MESSAGE).toBe("You can attach up to 2 videos.");
  });

  it("booking clip fetch keeps createdAt and sorts newest first", () => {
    const flatten = fs.readFileSync(
      path.join(__dirname, "../../../lib/lists/clipListUtils.ts"),
      "utf8"
    );
    const api = read("instantLessonClipsApi.ts");
    const tile = fs.readFileSync(
      path.join(__dirname, "../components/LockerClipTile.tsx"),
      "utf8"
    );
    expect(flatten).toContain('createdAt: strOrUndef("createdAt")');
    expect(api).toContain("sortClipsByCreatedAtDesc");
    expect(tile).toContain("formatClipCreatedAt");
  });

  it("clips step has one continue CTA, no nested scroll, no blocking alert", () => {
    const step = fs.readFileSync(path.join(__dirname, "../../booking-core/components/WizardStepClips.tsx"), "utf8");
    expect(step).toContain('testID="wizard-clips-continue"');
    expect(step).not.toContain("wizard-clips-skip");
    expect(step).not.toContain("ScrollView");
    expect(step).not.toContain("disabled={atMax}");
    const hook = read("booking-wizard/useInstantLessonBookingWizard.ts");
    expect(hook).not.toContain("Limit reached");
  });

  it("keeps the step-three request CTA outside the scrolling review content", () => {
    const modal = read(
      "booking-wizard/InstantLessonBookingWizardModal.tsx"
    );
    const scrollEnd = modal.indexOf("</ScrollView>");
    const footer = modal.indexOf('testID="wizard-confirm-footer"');

    expect(scrollEnd).toBeGreaterThan(-1);
    expect(footer).toBeGreaterThan(scrollEnd);
    expect(modal).toContain("showContinueButton={false}");
  });
});
