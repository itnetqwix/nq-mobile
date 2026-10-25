import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { useShareIntent } from "expo-share-intent";
import { AccountType } from "../../constants/accountType";
import { useAuth } from "../auth/context/AuthContext";
import { navigationRef } from "../../navigation/navigationRef";
import { canOpenSharedUpload, shareIntentToClips } from "./sharedVideoClips";
import type { CapturedClip } from "../capture/capturedClipsStorage";

const NAV_RETRY_MS = 250;
const NAV_RETRY_MAX = 40;

function openSharedUpload(clips: CapturedClip[]): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Capture",
      params: {
        screen: "CapturedClipUpload",
        params: {
          clips,
          shareTarget: "my-clips",
          showPrepareStep: clips.length === 1,
        },
      },
    },
  });
  return true;
}

/**
 * Receives videos shared to NetQwix from the OS share sheet (Photos → Share → NetQwix)
 * and routes them into the existing Locker clip upload screen. Shared files wait in the
 * hook until the user is signed in and navigation is mounted, so a cold start from the
 * share sheet — or a logged-out user — never loses the video.
 */
export function ShareIntentBridge() {
  const { status, user, accountType } = useAuth();
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntent({
    resetOnBackground: false,
  });
  const handlingRef = useRef(false);

  const signedIn = status === "signedIn";
  const userStatus = String((user as { status?: string } | null)?.status ?? "").toLowerCase();
  const blockedByAccountState =
    userStatus === "rejected" ||
    (accountType === AccountType.TRAINEE && userStatus === "pending");

  useEffect(() => {
    if (!hasShareIntent || handlingRef.current) return;

    const clips = shareIntentToClips(shareIntent);
    if (clips.length === 0) {
      // Nothing we can upload (e.g. a photo or link) — clear it so it doesn't linger.
      resetShareIntent();
      return;
    }
    if (!signedIn || blockedByAccountState) return; // keep waiting; effect re-runs on auth change

    handlingRef.current = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      if (
        canOpenSharedUpload({
          signedIn,
          navReady: navigationRef.isReady(),
          blockedByAccountState,
        }) &&
        openSharedUpload(clips)
      ) {
        resetShareIntent();
        handlingRef.current = false;
        return;
      }
      if (attempts++ >= NAV_RETRY_MAX) {
        handlingRef.current = false;
        resetShareIntent();
        Alert.alert("Couldn't open video", "Please try sharing the video to NetQwix again.");
        return;
      }
      timer = setTimeout(tick, NAV_RETRY_MS);
    };
    tick();

    return () => {
      if (timer) clearTimeout(timer);
      handlingRef.current = false;
    };
  }, [hasShareIntent, shareIntent, signedIn, blockedByAccountState, resetShareIntent]);

  useEffect(() => {
    if (error) resetShareIntent();
  }, [error, resetShareIntent]);

  return null;
}
