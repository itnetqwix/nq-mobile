import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "nq:signup-draft:v1";

export type SignupDraft = {
  step?: string;
  fullname?: string;
  email?: string;
  mobile?: string;
  accountType?: string;
  category?: string | null;
  dateOfBirth?: string;
  emailVerified?: boolean;
  /** When the email code was accepted; the server honours it for a limited time. */
  emailVerifiedAt?: string;
  phoneVerified?: boolean;
  updatedAt?: string;
};

/** Just under the server's 30 minutes (`signupOtpService.VERIFIED_MAX_AGE_MS`). */
const EMAIL_VERIFICATION_MAX_AGE_MS = 28 * 60 * 1000;

export function isEmailVerificationFresh(verifiedAt: string | undefined, now = Date.now()): boolean {
  if (!verifiedAt) return false;
  return now - new Date(verifiedAt).getTime() < EMAIL_VERIFICATION_MAX_AGE_MS;
}

export async function loadSignupDraft(): Promise<SignupDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SignupDraft;
  } catch {
    return null;
  }
}

export async function saveSignupDraft(draft: SignupDraft): Promise<void> {
  try {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ ...draft, updatedAt: new Date().toISOString() })
    );
  } catch {
    /* non-fatal */
  }
}

export async function clearSignupDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* non-fatal */
  }
}
