import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchSessionDetail } from "../home/api/homeApi";
import { hasViewerRated } from "../../lib/sessions/sessionRatingUtils";

const shownPrefix = "@netqwix:rating.shown:";
const pendingKey = "@netqwix:rating.pending";
const bannerDismissPrefix = "@netqwix:rating.banner.dismissed:";

/** In-call modal was submitted — do not auto-open again on timer end or locker. */
export async function hasShownSessionRating(lessonId: string): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(`${shownPrefix}${lessonId}`);
    return v === "1";
  } catch {
    return false;
  }
}

export async function markSessionRatingShown(lessonId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(`${shownPrefix}${lessonId}`, "1");
    await clearPendingSessionRating();
  } catch {
    /* noop */
  }
}

const ratedOnServer = new Map<string, Promise<boolean | "unknown">>();

/**
 * DB-backed "has the viewer reviewed this session?". The device flag alone misses
 * reviews from web / another device / reinstall, and persisted list rows can be stale.
 * `"unknown"` (network error) — callers must not auto-open the rating sheet.
 */
export function confirmViewerRated(
  sessionId: string,
  isTrainer: boolean
): Promise<boolean | "unknown"> {
  const key = `${sessionId}:${isTrainer ? "trainer" : "trainee"}`;
  const cached = ratedOnServer.get(key);
  if (cached) return cached;
  const check = (async (): Promise<boolean | "unknown"> => {
    if (await hasShownSessionRating(sessionId)) return true;
    try {
      const detail = await fetchSessionDetail(sessionId);
      if (!hasViewerRated(detail?.session, isTrainer)) return false;
      await markSessionRatingShown(sessionId);
      return true;
    } catch {
      return "unknown";
    }
  })();
  ratedOnServer.set(key, check);
  // Only a confirmed "rated" is final; retry "not rated" / errors on the next ask.
  void check.then((r) => {
    if (r !== true) ratedOnServer.delete(key);
  });
  return check;
}

/** User left the call without submitting — home can remind them. */
export async function stashPendingSessionRating(lessonId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(pendingKey, lessonId);
  } catch {
    /* noop */
  }
}

export async function peekPendingSessionRating(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(pendingKey);
  } catch {
    return null;
  }
}

export async function consumePendingSessionRating(): Promise<string | null> {
  try {
    const id = await AsyncStorage.getItem(pendingKey);
    if (id) await AsyncStorage.removeItem(pendingKey);
    return id;
  } catch {
    return null;
  }
}

export async function clearPendingSessionRating(): Promise<void> {
  try {
    await AsyncStorage.removeItem(pendingKey);
  } catch {
    /* noop */
  }
}

export async function isRatingBannerDismissed(lessonId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(`${bannerDismissPrefix}${lessonId}`)) === "1";
  } catch {
    return false;
  }
}

export async function dismissRatingBanner(lessonId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(`${bannerDismissPrefix}${lessonId}`, "1");
    await clearPendingSessionRating();
  } catch {
    /* noop */
  }
}
