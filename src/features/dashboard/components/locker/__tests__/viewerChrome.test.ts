/** The close button lives in the top bar, so the bar must not stay hidden on a stuck video. */
import { viewerTopBarHidden } from "../viewerChrome";

it("hides the top bar while a video plays untouched", () => {
  expect(viewerTopBarHidden({ controlsHidden: true, loading: false, error: false })).toBe(true);
});

it("shows it while the video is still loading", () => {
  expect(viewerTopBarHidden({ controlsHidden: true, loading: true, error: false })).toBe(false);
});

it("shows it when the video failed to load", () => {
  expect(viewerTopBarHidden({ controlsHidden: true, loading: false, error: true })).toBe(false);
});

it("shows it whenever the player controls are showing", () => {
  expect(viewerTopBarHidden({ controlsHidden: false, loading: false, error: false })).toBe(false);
});
