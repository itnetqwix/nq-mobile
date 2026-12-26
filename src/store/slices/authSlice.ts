import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { extractLoginTokens, summarizeLoginPayloadKeys } from "../../lib/http/parseLoginResponse";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import {
  getCurrentUser,
  postLogin,
  resolveAccountType,
} from "../../features/auth/api/authApi";
import {
  ensureAuthSessionRegistered,
  postLogout,
  revokeOtherAuthSessions,
} from "../../features/auth/api/authSessionsApi";
import {
  clearSession,
  getAccessToken,
  getAccountType,
  getSessionId,
  saveSession,
} from "../../features/auth/session/tokenStorage";
import { loadProfileCache } from "../../features/auth/session/profileCache";
import { setRememberMe } from "../../features/auth/session/rememberMe";
import { extractTwoFactorChallenge } from "../../features/auth/lib/twoFactorChallenge";
import { getKeepOtherDevicesSignedIn } from "../../features/auth/session/keepOtherDevices";
import {
  isDefinitiveAuthFailure,
  refreshAccessTokenResult,
} from "../../api/authRefresh";
import { registerMyChatPublicKey } from "../../features/chats/crypto/chatKeysApi";
import { applyLanguageFromUser } from "../../i18n/applyLanguageFromUser";
import { getGlobalQueryClient } from "../queryClientRef";
import {
  bumpAuthEpoch,
  getAuthEpoch,
  markAuthSessionEstablished,
  whileSigningOut,
} from "../../lib/auth/authSessionGuard";

export type AuthUser = Record<string, unknown> | null;
export type AuthStatus = "loading" | "signedOut" | "signedIn";

type AuthState = {
  status: AuthStatus;
  user: AuthUser;
  accountType: string | null;
};

const initialState: AuthState = {
  status: "loading",
  user: null,
  accountType: null,
};

/** How long a cold start waits for the server before opening the app on the cached profile. */
export const HYDRATE_WAIT_BUDGET_MS = 1000;

type SessionCheck =
  | { kind: "ok"; user: AuthUser; accountType: string | null }
  /** Server could not be reached — tokens are kept. */
  | { kind: "offline"; accountType: string | null }
  | { kind: "invalid" }
  | { kind: "superseded" };

async function loadVerifiedProfile(isSuperseded: () => boolean): Promise<SessionCheck> {
  const [me, at] = await Promise.all([
    getCurrentUser({ skipAuthSignOut: true }),
    getAccountType(),
  ]);
  if (isSuperseded()) return { kind: "superseded" };
  void applyLanguageFromUser(me);
  const sid = await getSessionId();
  if (!sid) await ensureAuthSessionRegistered().catch(() => undefined);
  return { kind: "ok", user: me, accountType: at ?? resolveAccountType(me) };
}

/** Confirms the stored session with the server. Wipes tokens only when auth is definitively invalid. */
async function checkSession(
  tokenAtStart: string,
  isSuperseded: () => boolean
): Promise<SessionCheck> {
  try {
    return await loadVerifiedProfile(isSuperseded);
  } catch {
    if (isSuperseded()) return { kind: "superseded" };
    const refreshResult = await refreshAccessTokenResult();
    if (refreshResult === "ok") {
      try {
        return await loadVerifiedProfile(isSuperseded);
      } catch (afterRefreshError) {
        if (isDefinitiveAuthFailure(afterRefreshError)) {
          const tokenNow = await getAccessToken();
          if (tokenNow) await clearSession();
          return { kind: "invalid" };
        }
        // Network blip after a successful refresh — keep the session.
        return { kind: "offline", accountType: await getAccountType() };
      }
    }

    // Only wipe tokens when auth is definitively invalid (web parity). A refresh that could not
    // be answered (5xx, no network) is not that, whatever the first request got.
    if (refreshResult === "unauthorized") {
      const tokenNow = await getAccessToken();
      if (tokenNow && tokenNow === tokenAtStart) {
        await clearSession();
      }
      return { kind: "invalid" };
    }

    // Transport / transient failure — keep SecureStore tokens.
    return { kind: "offline", accountType: await getAccountType() };
  }
}

export const hydrateAuth = createAsyncThunk(
  "auth/hydrate",
  async (_, { dispatch, rejectWithValue }) => {
    let expectedEpoch = getAuthEpoch();
    const tokenAtStart = await getAccessToken();
    if (!tokenAtStart) {
      return { user: null, accountType: null, signedIn: false as const };
    }

    const cached = await loadProfileCache();
    const check = checkSession(tokenAtStart, () => expectedEpoch !== getAuthEpoch());

    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    const result = cached
      ? await Promise.race([
          check,
          new Promise<null>((resolve) => {
            waitTimer = setTimeout(() => resolve(null), HYDRATE_WAIT_BUDGET_MS);
          }),
        ])
      : await check;
    if (waitTimer) clearTimeout(waitTimer);

    // Slow server: open on the cached profile now and apply the answer when it arrives.
    if (result === null) {
      markAuthSessionEstablished();
      expectedEpoch = getAuthEpoch();
      void check.then((late) => {
        if (expectedEpoch !== getAuthEpoch() && late.kind !== "invalid") return;
        if (late.kind === "invalid") void dispatch(clearSessionLocalThunk());
        else if (late.kind === "ok") {
          dispatch(sessionVerified({ user: late.user, accountType: late.accountType }));
        }
      });
      return { user: cached!.user, accountType: cached!.accountType, signedIn: true as const };
    }

    if (result.kind === "superseded") return rejectWithValue("superseded");
    if (result.kind === "invalid") return rejectWithValue("hydrate_failed");

    markAuthSessionEstablished();
    return {
      user: result.kind === "ok" ? result.user : (cached?.user ?? null),
      accountType: result.accountType,
      signedIn: true as const,
    };
  }
);

export const completeSessionFromTokens = createAsyncThunk(
  "auth/completeSessionFromTokens",
  async (
    tokens: {
      access_token: string;
      account_type: string;
      refresh_token?: string;
      session_id?: string;
      /** Only password sign-in has the checkbox; every other route stays signed in. */
      rememberMe?: boolean;
    },
    { rejectWithValue }
  ) => {
    bumpAuthEpoch();
    await setRememberMe(tokens.rememberMe ?? true);
    await saveSession(tokens.access_token, tokens.account_type, {
      refreshToken: tokens.refresh_token,
      sessionId: tokens.session_id,
    });
    try {
      const me = await getCurrentUser({ skipAuthSignOut: true });
      const accountType = resolveAccountType(me, tokens.account_type);
      if (accountType) {
        await saveSession(tokens.access_token, accountType, {
          refreshToken: tokens.refresh_token,
          sessionId: tokens.session_id,
        });
      }
      void applyLanguageFromUser(me);
      const sid = await getSessionId();
      if (!sid) await ensureAuthSessionRegistered().catch(() => undefined);
      const keepOthers = await getKeepOtherDevicesSignedIn();
      if (!keepOthers) {
        await revokeOtherAuthSessions().catch(() => undefined);
      }
      markAuthSessionEstablished();
      /** Fresh session — drop stale queries (esp. trainer-only) so refetch cannot 401-sign-out. */
      getGlobalQueryClient()?.clear();
      void registerMyChatPublicKey().catch(() => undefined);
      return { user: me, accountType: accountType ?? tokens.account_type };
    } catch (e) {
      await clearSession();
      return rejectWithValue(
        `Login succeeded but profile could not load: ${getApiErrorMessage(e)}`
      );
    }
  }
);

/** Clears local tokens without waiting on native SecureStore sequentially thrashing. */
async function clearSessionBestEffort(): Promise<void> {
  try {
    await clearSession();
  } catch {
    /* ignore — login still proceeds */
  }
}

export const signInThunk = createAsyncThunk(
  "auth/signIn",
  async (
    {
      email,
      password,
      rememberMe = true,
    }: { email: string; password: string; rememberMe?: boolean },
    { dispatch, rejectWithValue }
  ) => {
    try {
      // Wipe stale SecureStore session before credential exchange — on iOS a
      // leftover Bearer + parallel grace 401 refresh raced login into a hang.
      bumpAuthEpoch();
      await clearSessionBestEffort();
      const remember = rememberMe === true;
      await setRememberMe(remember);
      const res = await postLogin({
        email,
        password,
        rememberMe: remember,
      });
      const challenge = extractTwoFactorChallenge(res);
      if (challenge) {
        return rejectWithValue({
          message: "two_factor_required",
          twoFactor: { ...challenge, rememberMe: remember },
        });
      }
      const tokens = extractLoginTokens(res);
      if (!tokens) {
        return rejectWithValue(
          `Unexpected login response (no tokens). ${summarizeLoginPayloadKeys(res)}`
        );
      }
      const result = await dispatch(completeSessionFromTokens({ ...tokens, rememberMe: remember }));
      if (completeSessionFromTokens.rejected.match(result)) {
        return rejectWithValue(String(result.payload));
      }
      return result.payload;
    } catch (e) {
      const message = getApiErrorMessage(e, "Sign in failed.");
      const data = (
        e as {
          data?: {
            retryAfterSeconds?: number;
            attemptsLeft?: number;
            wakeUpRequired?: boolean;
            accountState?: string;
            pendingDeletion?: boolean;
          };
        }
      )?.data;
      if (
        data?.retryAfterSeconds ||
        data?.attemptsLeft !== undefined ||
        data?.wakeUpRequired ||
        data?.accountState ||
        data?.pendingDeletion
      ) {
        return rejectWithValue({
          message,
          retryAfterSeconds: data.retryAfterSeconds,
          attemptsLeft: data.attemptsLeft,
          wakeUpRequired: data.wakeUpRequired,
          accountState: data.accountState,
          pendingDeletion: data.pendingDeletion,
        });
      }
      return rejectWithValue(message);
    }
  }
);

/** Clears local session only (no server revoke) — used after invalid/expired tokens. */
export const clearSessionLocalThunk = createAsyncThunk(
  "auth/clearSessionLocal",
  async () => {
    bumpAuthEpoch();
    await clearSession();
    getGlobalQueryClient()?.clear();
  }
);

export const signOutThunk = createAsyncThunk("auth/signOut", async () => {
  bumpAuthEpoch();
  await whileSigningOut(endSession);
  getGlobalQueryClient()?.clear();
});

async function endSession(): Promise<void> {
  // Needs the access token, so it goes before logout and the local wipe. Never blocks sign-out.
  // Loaded on demand: it pulls in the native notification modules, which the slice does not need.
  try {
    const { unregisterDevicePushToken } = await import(
      "../../features/notifications/pushTokens"
    );
    await unregisterDevicePushToken();
  } catch {
    /* best effort */
  }
  try {
    await postLogout();
    await clearSession();
  } catch {
    /** Still sign out locally. */
  }
}

export const refreshUserThunk = createAsyncThunk("auth/refreshUser", async () => {
  const token = await getAccessToken();
  if (!token) return null;
  const me = await getCurrentUser();
  void applyLanguageFromUser(me);
  const at = await getAccountType();
  return {
    user: me,
    accountType: at ?? resolveAccountType(me),
  };
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    /** Server answer that arrived after the app had already opened on the cached profile. */
    sessionVerified(state, action: PayloadAction<{ user: AuthUser; accountType: string | null }>) {
      if (state.status !== "signedIn") return;
      state.user = action.payload.user;
      if (action.payload.accountType) state.accountType = action.payload.accountType;
    },
    patchUser(state, action: PayloadAction<Record<string, unknown>>) {
      state.user = state.user
        ? { ...state.user, ...action.payload }
        : { ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateAuth.pending, (state) => {
        if (state.status !== "signedIn") {
          state.status = "loading";
        }
      })
      .addCase(hydrateAuth.fulfilled, (state, action) => {
        if (action.payload.signedIn === false) {
          state.user = null;
          state.accountType = null;
          state.status = "signedOut";
          return;
        }
        state.user = action.payload.user;
        state.accountType = action.payload.accountType;
        state.status = "signedIn";
      })
      .addCase(hydrateAuth.rejected, (state, action) => {
        if (action.payload === "superseded" || state.status === "signedIn") {
          return;
        }
        state.user = null;
        state.accountType = null;
        state.status = "signedOut";
      })
      .addCase(completeSessionFromTokens.fulfilled, (state, action) => {
        state.user = action.payload.user;
        state.accountType = action.payload.accountType;
        state.status = "signedIn";
      })
      .addCase(signInThunk.fulfilled, (state, action) => {
        const payload = action.payload as { user: AuthUser; accountType: string } | undefined;
        if (!payload) return;
        state.user = payload.user;
        state.accountType = payload.accountType;
        state.status = "signedIn";
      })
      .addCase(signOutThunk.fulfilled, (state) => {
        state.user = null;
        state.accountType = null;
        state.status = "signedOut";
      })
      .addCase(clearSessionLocalThunk.fulfilled, (state) => {
        state.user = null;
        state.accountType = null;
        state.status = "signedOut";
      })
      .addCase(refreshUserThunk.fulfilled, (state, action) => {
        if (!action.payload) return;
        state.user = action.payload.user;
        if (action.payload.accountType) state.accountType = action.payload.accountType;
      });
  },
});

export const { patchUser, sessionVerified } = authSlice.actions;
export default authSlice.reducer;
