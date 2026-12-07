import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform } from "react-native";
import * as StoreReview from "expo-store-review";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { track } from "../../lib/analytics";

/**
 * Store-review prompt gate.
 *
 * Neither Apple nor Google tells the app whether the user already reviewed, so
 * "already reviewed" is approximated by our own back-off: after we prompt, stay
 * quiet for COOLDOWN_DAYS; after Rate/Not-now twice, never ask again.
 * Only ever called after a 4–5★ in-app lesson rating, never mid-lesson.
 */

const KEY = "@netqwix:storeReview.v1";
const DAY = 24 * 60 * 60 * 1000;

export const MIN_POSITIVE_RATINGS = 2;
export const COOLDOWN_DAYS = 120;
export const SNOOZE_DAYS = 30;
export const MAX_LIFETIME_PROMPTS = 3;
/** Rating at/above which a lesson counts as a happy moment. */
export const POSITIVE_STAR_MIN = 4;

export const IOS_APP_ID = "6778370988";
export const ANDROID_PACKAGE = "com.netqwix.mobile";

export type RatingScores = { session: number; audio: number; recommend: number };

/**
 * A "happy moment" needs every score the trainee gave to be 4★ or higher. A 5★ lesson with a
 * "would not recommend" is mixed feedback, so it never earns a store prompt.
 */
export function isPositiveRating(s: RatingScores): boolean {
  return [s.session, s.audio, s.recommend].every((v) => Number.isFinite(v) && v >= POSITIVE_STAR_MIN);
}

export type StoreReviewState = {
  positiveRatings: number;
  prompts: number;
  lastPromptAt: number | null;
  snoozedUntil: number | null;
  lastPromptVersion: string | null;
};

const EMPTY: StoreReviewState = {
  positiveRatings: 0,
  prompts: 0,
  lastPromptAt: null,
  snoozedUntil: null,
  lastPromptVersion: null,
};

/** Pure gate — all inputs explicit so it can be unit-tested with a fake clock. */
export function isEligibleForStorePrompt(
  state: StoreReviewState,
  now: number,
  appVersion: string
): boolean {
  if (state.positiveRatings < MIN_POSITIVE_RATINGS) return false;
  if (state.prompts >= MAX_LIFETIME_PROMPTS) return false;
  if (state.snoozedUntil && now < state.snoozedUntil) return false;
  if (state.lastPromptAt && now - state.lastPromptAt < COOLDOWN_DAYS * DAY) return false;
  if (state.lastPromptVersion && state.lastPromptVersion === appVersion) return false;
  return true;
}

export type ServerStoreReviewState = {
  prompts: number;
  lastPromptAt: number | null;
  lastSnoozedAt: number | null;
};

/** Server events survive reinstalls / other devices; take the stricter of local vs server. */
export function mergeServerState(
  local: StoreReviewState,
  server: ServerStoreReviewState | null
): StoreReviewState {
  if (!server) return local;
  const latest = (a: number | null, b: number | null) =>
    a == null ? b : b == null ? a : Math.max(a, b);
  const serverSnooze = server.lastSnoozedAt ? server.lastSnoozedAt + SNOOZE_DAYS * DAY : null;
  return {
    ...local,
    prompts: Math.max(local.prompts, server.prompts),
    lastPromptAt: latest(local.lastPromptAt, server.lastPromptAt),
    snoozedUntil: latest(local.snoozedUntil, serverSnooze),
  };
}

async function fetchServerState(): Promise<ServerStoreReviewState | null> {
  try {
    const res = await apiClient.get(API_ROUTES.analytics.storeReviewState);
    const d = res?.data?.data;
    if (!d || typeof d.prompts !== "number") return null;
    return {
      prompts: d.prompts,
      lastPromptAt: d.lastPromptAt ?? null,
      lastSnoozedAt: d.lastSnoozedAt ?? null,
    };
  } catch {
    return null;
  }
}

export async function loadState(): Promise<StoreReviewState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

async function save(state: StoreReviewState): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* noop */
  }
}

/**
 * Call after a trainee rating lands. Returns true when the "Enjoying NetQwix?"
 * ask should be shown now. Low ratings never count and never prompt.
 */
export async function recordRatingAndCheckPrompt(
  stars: RatingScores,
  appVersion: string,
  now: number = Date.now()
): Promise<boolean> {
  if (!isPositiveRating(stars)) return false;
  const state = await loadState();
  state.positiveRatings += 1;
  await save(state);
  // Only hit the network when the local gate already says yes.
  if (!isEligibleForStorePrompt(state, now, appVersion)) return false;
  return isEligibleForStorePrompt(mergeServerState(state, await fetchServerState()), now, appVersion);
}

export async function markPromptShown(appVersion: string, now: number = Date.now()) {
  const state = await loadState();
  state.prompts += 1;
  state.lastPromptAt = now;
  state.lastPromptVersion = appVersion;
  await save(state);
  track("store_review_prompt_shown", { props: { platform: Platform.OS, appVersion } });
}

export async function snoozeStorePrompt(now: number = Date.now()) {
  const state = await loadState();
  state.snoozedUntil = now + SNOOZE_DAYS * DAY;
  await save(state);
  track("store_review_prompt_snoozed", { props: { platform: Platform.OS } });
}

/** Native in-app review dialog. The OS may silently skip it (quota); that is expected. */
export async function requestStoreReview(): Promise<void> {
  track("store_review_prompt_rate_tapped", { props: { platform: Platform.OS } });
  try {
    if (await StoreReview.hasAction()) {
      await StoreReview.requestReview();
      return;
    }
  } catch {
    /* fall through to the store page */
  }
  // No in-app dialog on this device (no Play Store, sideload…): open the listing instead.
  await openStoreListing();
}

/** Settings fallback — opens the store's write-review page directly. */
export async function openStoreListing(): Promise<void> {
  const url =
    Platform.OS === "ios"
      ? IOS_APP_ID
        ? `itms-apps://itunes.apple.com/app/id${IOS_APP_ID}?action=write-review`
        : null
      : `market://details?id=${ANDROID_PACKAGE}`;
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch {
    if (Platform.OS === "android") {
      await Linking.openURL(`https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`).catch(
        () => undefined
      );
    }
  }
}
