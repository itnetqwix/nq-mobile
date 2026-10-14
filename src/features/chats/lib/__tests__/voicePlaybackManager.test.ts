import { claimVoicePlayback, releaseVoicePlayback } from "../voicePlaybackManager";

describe("voicePlaybackManager", () => {
  it("pauses the previously active player when another claims playback", () => {
    const pauseA = jest.fn();
    const pauseB = jest.fn();
    claimVoicePlayback("a", pauseA);
    claimVoicePlayback("b", pauseB);
    expect(pauseA).toHaveBeenCalledTimes(1);
    expect(pauseB).not.toHaveBeenCalled();
    releaseVoicePlayback("b");
  });

  it("does not pause itself when re-claiming, and ignores releases from non-owners", () => {
    const pauseA = jest.fn();
    claimVoicePlayback("a", pauseA);
    claimVoicePlayback("a", pauseA);
    expect(pauseA).not.toHaveBeenCalled();
    const pauseC = jest.fn();
    releaseVoicePlayback("zzz"); // not the owner
    claimVoicePlayback("c", pauseC);
    expect(pauseA).toHaveBeenCalledTimes(1);
    releaseVoicePlayback("c");
  });
});
