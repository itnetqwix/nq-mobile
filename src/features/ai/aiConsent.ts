/**
 * Consent for sending personal data to a third-party AI provider.
 *
 * App Store Guideline 5.1.1(i) / 5.1.2(i): before personal data is shared with a
 * third-party AI, the app must say who receives it and what is sent, and get the
 * user's permission. NetQwix AI features (Zizzy chat, voice input and voice search,
 * chat voice-message transcripts, lesson transcripts, bio suggestions, lesson
 * summaries, review insights, smart scheduling, clip tagging) run on OpenAI
 * through our backend, so every one of them is gated here.
 *
 * Consent is stored per signed-in user on this device and can be withdrawn in
 * Settings → Privacy. Changing the provider or the data types sent must bump
 * `CONSENT_VERSION` so everyone is asked again.
 */
import { useSyncExternalStore } from "react";
import {
  hydrateHotStorageFallback,
  mmkvHotStorage,
} from "../../lib/storage/mmkvHotStorage";

export const AI_PROVIDER_NAME = "OpenAI";
const CONSENT_VERSION = 2;
const STORAGE_KEY = "prefs:ai_third_party_consent";

type Stored = { v: number; userId: string };

let activeUserId: string | null = null;
const listeners = new Set<() => void>();
let snapshot = false;

function read(): boolean {
  if (!activeUserId) return false;
  try {
    const raw = mmkvHotStorage.getString(STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<Stored>;
    return parsed.v === CONSENT_VERSION && parsed.userId === activeUserId;
  } catch {
    return false;
  }
}

function refresh() {
  const next = read();
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

/** Call whenever the signed-in user changes (null when signed out). */
export function setAiConsentUser(userId: string | null): void {
  activeUserId = userId;
  refresh();
}

export function hasAiConsent(): boolean {
  return read();
}

export function grantAiConsent(): void {
  if (!activeUserId) return;
  const value: Stored = { v: CONSENT_VERSION, userId: activeUserId };
  mmkvHotStorage.set(STORAGE_KEY, JSON.stringify(value));
  refresh();
}

export function revokeAiConsent(): void {
  mmkvHotStorage.delete(STORAGE_KEY);
  refresh();
}

export function useAiConsent(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => snapshot,
    () => snapshot
  );
}

export class AiConsentRequiredError extends Error {
  constructor() {
    super("AI features need your permission to share data with OpenAI.");
    this.name = "AiConsentRequiredError";
  }
}

/** Backstop for every outbound AI request: never send without consent. */
export function assertAiConsent(): void {
  if (!hasAiConsent()) throw new AiConsentRequiredError();
}

type Presenter = () => Promise<boolean>;
let presenter: Presenter | null = null;
let pending: Promise<boolean> | null = null;

/** The mounted `AiConsentProvider` registers the modal here. */
export function registerAiConsentPresenter(p: Presenter | null): void {
  presenter = p;
}

/**
 * Resolve true if the user has consented (asking first if needed). Concurrent
 * callers share one prompt. Resolves false when declined or no UI is mounted.
 */
export async function ensureAiConsent(): Promise<boolean> {
  await hydrateHotStorageFallback().catch(() => undefined);
  refresh();
  if (hasAiConsent()) return true;
  if (!presenter) return false;
  if (!pending) {
    pending = presenter().finally(() => {
      pending = null;
    });
  }
  return pending;
}
