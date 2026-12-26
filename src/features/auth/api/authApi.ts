import { isAxiosError } from "axios";
import { Platform } from "react-native";
import { fetch as expoFetch } from "expo/fetch";
import { apiClient } from "../../../api/client";
import { browserLikeUserAgent } from "../../../api/browserRequestHeaders";
import { API_BASE_URL } from "../../../config/env";
import { API_ROUTES } from "../../../constants/routes";
import { getClientSessionHeaders } from "../session/clientSessionHeaders";
import { iosWebViewFetch, iosWebViewFetchAvailable } from "../../../api/iosWebViewFetch";
import { withTypedEmail } from "../lib/withTypedEmail";
import type { LoginResponse, SignUpPayload } from "./types";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isAbortError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const name = String((e as { name?: string }).name ?? "");
  const msg = String((e as { message?: string }).message ?? "").toLowerCase();
  return (
    name === "AbortError" ||
    msg.includes("aborted") ||
    msg.includes("canceled") ||
    msg.includes("timeout") ||
    // The WKWebView transport's own wording: fall back to native fetch and retry.
    msg.includes("webview fetch timed out")
  );
}

function isTransientNetworkError(e: unknown): boolean {
  if (isAbortError(e)) return true;
  if (isAxiosError(e)) {
    if (e.code === "ERR_NETWORK" || e.code === "ECONNABORTED") return true;
    const msg = (e.message || "").toLowerCase();
    if (msg === "network error" || msg.includes("network request failed")) return true;
  }
  const msg = String((e as { message?: string })?.message ?? e).toLowerCase();
  return msg.includes("network request failed") || msg.includes("failed to fetch");
}

/** Server responded (4xx/5xx) — do not treat as a transport failure or retry another stack. */
function isHttpResponseError(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  return typeof status === "number" && status >= 400;
}

function loginHeaders(): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": browserLikeUserAgent(),
    ...getClientSessionHeaders({ rich: true }),
  };
}

function parseLoginJson(text: string, status: number): LoginResponse {
  let data: LoginResponse;
  try {
    data = (text ? JSON.parse(text) : {}) as LoginResponse;
  } catch {
    throw Object.assign(new Error(`Login returned non-JSON (${status})`), { status });
  }
  if (status < 200 || status >= 300) {
    const errMsg =
      (data as { error?: string; message?: string })?.error ||
      (data as { message?: string })?.message ||
      `Login failed (${status})`;
    throw Object.assign(new Error(String(errMsg)), { status, data });
  }
  return data;
}

/**
 * iOS: native POSTs to Cloudflare hang (GET works). Use WKWebView (Safari stack) first.
 * Android: RN fetch.
 */
async function postLoginOnce(
  payload: { email: string; password: string; rememberMe?: boolean },
  attempt: number
): Promise<LoginResponse> {
  const url = `${API_BASE_URL}${API_ROUTES.auth.login}`;
  const body = JSON.stringify(payload);
  const headers = loginHeaders();

  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log(
      `[auth] login POST → ${url} (${Platform.OS}, attempt ${attempt}, ${body.length} bytes)`
    );
  }

  if (iosWebViewFetchAvailable()) {
    try {
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.log("[auth] trying transport=wkwebview");
      }
      const started = Date.now();
      const result = await iosWebViewFetch({
        url,
        method: "POST",
        headers,
        body,
        timeoutMs: 25_000,
      });
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.log(
          `[auth] login wkwebview ← ${result.status} in ${Date.now() - started}ms`,
          result.text.slice(0, 160)
        );
      }
      return parseLoginJson(result.text, result.status);
    } catch (e) {
      // Wrong password and other API errors must surface immediately — falling
      // back to native fetch turns a 400 into a misleading connection error.
      if (isHttpResponseError(e) || !isTransientNetworkError(e)) {
        throw e;
      }
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.warn(
          "[auth] wkwebview login failed, falling back to native",
          String((e as Error)?.message ?? e)
        );
      }
    }
  }

  const doFetch =
    Platform.OS === "ios"
      ? (expoFetch as typeof fetch)
      : globalThis.fetch.bind(globalThis);
  const controller = new AbortController();
  const timeoutMs = Platform.OS === "ios" ? 12_000 : 30_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.log("[auth] trying transport=native-fetch");
    }
    const res = await doFetch(url, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.log(`[auth] login native ← ${res.status} in ${Date.now() - started}ms`);
    }
    return parseLoginJson(text, res.status);
  } catch (e) {
    // A refusal the server explained is the answer. An unreadable error page carries no `data`.
    if (isHttpResponseError(e) && "data" in (e as object)) throw e;
    throw Object.assign(
      new Error(
        Platform.OS === "ios" && __DEV__
          ? "Sign-in timed out on iPhone. Native POSTs are blocked by Cloudflare; WebView login also failed. Disable HTTP/3 on api-netqwix.com or try again."
          : "Sign-in failed. Check your connection and try again."
      ),
      { cause: e }
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POST `/auth/login` — same contract as web `auth.api.js` (`loginModel`: `email`, `password`).
 */
export async function postLogin(body: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<LoginResponse> {
  return withTypedEmail(body.email, (email) =>
    sendLogin({
      email,
      password: body.password,
      // Match web: only treat an explicit true as remember-on.
      rememberMe: body.rememberMe === true,
    })
  );
}

async function sendLogin(payload: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<LoginResponse> {
  const maxAttempts = Platform.OS === "ios" ? 2 : 3;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.log(`[auth] login attempt ${attempt}/${maxAttempts}`);
      }
      const data = await postLoginOnce(payload, attempt);
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.log("[auth] login HTTP ok");
      }
      return data;
    } catch (e) {
      lastError = e;
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.warn(
          `[auth] login attempt ${attempt} failed`,
          isAxiosError(e)
            ? `${e.code ?? ""} ${e.message} status=${e.response?.status ?? "?"}`
            : `${(e as Error)?.message ?? e}`
        );
      }
      if (attempt < maxAttempts && isTransientNetworkError(e)) {
        await sleep(400 * attempt);
        continue;
      }
      throw e;
    }
  }
  throw lastError;
}

export async function postSignUp(payload: SignUpPayload): Promise<unknown> {
  const body: Record<string, unknown> = {
    ...payload,
    email: payload.email.toLowerCase(),
    isGoogleRegister: payload.isGoogleRegister ?? false,
    isAppleRegister: payload.isAppleRegister ?? false,
  };
  if (payload.sso_signup_token) body.sso_signup_token = payload.sso_signup_token;
  if (payload.referral_code) body.referral_code = payload.referral_code;
  if (payload.referrer_id) body.referrer_id = payload.referrer_id;
  if (payload.affiliate_click_id) body.affiliate_click_id = payload.affiliate_click_id;
  const { data } = await apiClient.post(API_ROUTES.auth.signup, body);
  return data;
}

export async function postForgotPassword(typed: string): Promise<unknown> {
  return withTypedEmail(typed, async (email) => {
    const { data } = await apiClient.post(API_ROUTES.auth.forgotPassword, { email });
    return data;
  });
}

/** Normalise GET /user/me bodies (`userInfo` at top level or under `data` / `result`). */
export function parseUserMeResponse(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object") return {};
  const root = data as Record<string, unknown>;
  if (root.userInfo && typeof root.userInfo === "object" && !Array.isArray(root.userInfo)) {
    return root.userInfo as Record<string, unknown>;
  }
  const nested = root.data ?? root.result;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const block = nested as Record<string, unknown>;
    if (block.userInfo && typeof block.userInfo === "object" && !Array.isArray(block.userInfo)) {
      return block.userInfo as Record<string, unknown>;
    }
    const inner = block.data;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      const innerBlock = inner as Record<string, unknown>;
      if (
        innerBlock.userInfo &&
        typeof innerBlock.userInfo === "object" &&
        !Array.isArray(innerBlock.userInfo)
      ) {
        return innerBlock.userInfo as Record<string, unknown>;
      }
    }
  }
  return root;
}

function resolveAccountType(
  user: Record<string, unknown>,
  fallback?: string | null
): string | null {
  const fromUser =
    (user.account_type as string) ?? (user.accountType as string) ?? null;
  return fromUser ?? fallback ?? null;
}

/** GET /user/me — userController returns `result.result` JSON; primary field is `userInfo`. */
export async function getCurrentUser(options?: {
  skipAuthSignOut?: boolean;
}): Promise<Record<string, unknown>> {
  const { data } = await apiClient.get<Record<string, unknown>>(API_ROUTES.user.me, {
    _skipAuthSignOut: options?.skipAuthSignOut,
  } as { _skipAuthSignOut?: boolean });
  return parseUserMeResponse(data);
}

export { resolveAccountType };
