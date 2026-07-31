import {
  annotationUnlocked,
  isLiveAnnotationStage,
} from "../annotationGate";

describe("annotation gate", () => {
  it("keeps a live-focused tile annotatable while clips still buffer", () => {
    // The reported bug: pen was dead on the peer's fullscreen tile until the
    // clip readiness handshake completed.
    expect(
      annotationUnlocked({
        hasClipStage: true,
        inLiveFocus: true,
        clipsInteractive: false,
      })
    ).toBe(true);
  });

  it("never gates a clipless lesson on clip readiness", () => {
    expect(
      annotationUnlocked({
        hasClipStage: false,
        inLiveFocus: false,
        clipsInteractive: false,
      })
    ).toBe(true);
  });

  it("still waits for the buffer before marking up a clip", () => {
    expect(
      annotationUnlocked({
        hasClipStage: true,
        inLiveFocus: false,
        clipsInteractive: false,
      })
    ).toBe(false);
    expect(
      annotationUnlocked({
        hasClipStage: true,
        inLiveFocus: false,
        clipsInteractive: true,
      })
    ).toBe(true);
  });

  it("treats only the clip stage without live focus as a clip stage", () => {
    expect(isLiveAnnotationStage({ hasClipStage: true, inLiveFocus: false })).toBe(
      false
    );
    expect(isLiveAnnotationStage({ hasClipStage: true, inLiveFocus: true })).toBe(
      true
    );
    expect(isLiveAnnotationStage({ hasClipStage: false, inLiveFocus: false })).toBe(
      true
    );
  });
});
