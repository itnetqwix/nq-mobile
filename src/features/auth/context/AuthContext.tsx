import React, { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mmkvHotStorage } from "../../../lib/storage/mmkvHotStorage";
import { useProactiveTokenRefresh } from "../../../lib/auth/useProactiveTokenRefresh";
import {
  completeSessionFromTokens as completeSessionFromTokensThunk,
  patchUser,
  refreshUserThunk,
  signInThunk,
  signOutThunk,
} from "../../../store/slices/authSlice";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  selectAccountType,
  selectAuthStatus,
  selectAuthUser,
} from "../../../store/selectors";
import { migrateGuestCapturedClips } from "../../capture/capturedClipsStorage";
import type { TwoFactorChallenge } from "../lib/twoFactorChallenge";

export type AuthUser = Record<string, unknown> | null;
export type AuthStatus = "loading" | "signedOut" | "signedIn";

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser;
  accountType: string | null;
  signIn: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  completeSessionFromTokens: (tokens: {
    access_token: string;
    account_type: string;
    refresh_token?: string;
    session_id?: string;
    rememberMe?: boolean;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  patchUser: (patch: Record<string, unknown>) => void;
};

const QUERY_OWNER_KEY = "nq-query-cache-owner";

const AuthContext = createContext<AuthContextValue | null>(null);

/** Thin bridge — state lives in Redux (`auth` slice). */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectAuthUser);
  const accountType = useAppSelector(selectAccountType);

  useProactiveTokenRefresh(status === "signedIn");

  // The React Query cache is persisted for 24h and its keys carry no user id, so without this a second
  // account on the same device briefly sees the previous account's balances, points, chats, etc.
  const queryClient = useQueryClient();
  const userId = user && (user as { _id?: unknown })._id ? String((user as { _id?: unknown })._id) : null;
  useEffect(() => {
    if (status === "signedOut") {
      queryClient.clear();
      mmkvHotStorage.delete(QUERY_OWNER_KEY);
      return;
    }
    if (status !== "signedIn" || !userId) return;
    const owner = mmkvHotStorage.getString(QUERY_OWNER_KEY);
    if (owner && owner !== userId) queryClient.clear();
    mmkvHotStorage.set(QUERY_OWNER_KEY, userId);
  }, [status, userId, queryClient]);

  const signIn = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      const result = await dispatch(signInThunk({ email, password, rememberMe }));
      if (signInThunk.rejected.match(result)) {
        const payload = result.payload as
          | {
              message?: string;
              accountState?: string | null;
              wakeUpRequired?: boolean;
              pendingDeletion?: boolean;
              retryAfterSeconds?: number;
              attemptsLeft?: number;
              twoFactor?: TwoFactorChallenge;
            }
          | string
          | undefined;
        const message =
          typeof payload === "string"
            ? payload
            : payload?.message ?? "Sign in failed.";
        const err: Error & {
          accountState?: string | null;
          wakeUpRequired?: boolean;
          pendingDeletion?: boolean;
          retryAfterSeconds?: number;
          attemptsLeft?: number;
          twoFactor?: TwoFactorChallenge;
        } = new Error(message);
        if (payload && typeof payload !== "string") {
          err.accountState = payload.accountState ?? null;
          err.wakeUpRequired = !!payload.wakeUpRequired;
          err.pendingDeletion = !!payload.pendingDeletion;
          err.retryAfterSeconds = payload.retryAfterSeconds;
          err.attemptsLeft = payload.attemptsLeft;
          err.twoFactor = payload.twoFactor;
        }
        throw err;
      }
      const signedInUser = (result.payload as { user?: { _id?: string } } | undefined)?.user;
      if (signedInUser?._id) {
        void migrateGuestCapturedClips(String(signedInUser._id));
      }
    },
    [dispatch]
  );

  const completeSessionFromTokens = useCallback(
    async (tokens: {
      access_token: string;
      account_type: string;
      refresh_token?: string;
      session_id?: string;
      rememberMe?: boolean;
    }) => {
      const result = await dispatch(completeSessionFromTokensThunk(tokens));
      if (completeSessionFromTokensThunk.rejected.match(result)) {
        throw new Error(String(result.payload ?? "Session failed."));
      }
      const userId = (result.payload as { user?: { _id?: string } } | undefined)?.user?._id;
      if (userId) {
        void migrateGuestCapturedClips(String(userId));
      }
    },
    [dispatch]
  );

  const signOut = useCallback(async () => {
    await dispatch(signOutThunk());
  }, [dispatch]);

  const refreshUser = useCallback(async () => {
    await dispatch(refreshUserThunk());
  }, [dispatch]);

  const patchUserLocal = useCallback(
    (patch: Record<string, unknown>) => {
      dispatch(patchUser(patch));
    },
    [dispatch]
  );

  const value = useMemo(
    () => ({
      status,
      user,
      accountType,
      signIn,
      completeSessionFromTokens,
      signOut,
      refreshUser,
      patchUser: patchUserLocal,
    }),
    [
      status,
      user,
      accountType,
      signIn,
      completeSessionFromTokens,
      signOut,
      refreshUser,
      patchUserLocal,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

/** Read auth directly from Redux (no context). */
export function useAuthStore() {
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectAuthUser);
  const accountType = useAppSelector(selectAccountType);
  return { status, user, accountType };
}
