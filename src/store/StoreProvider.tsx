import React, { useEffect } from "react";
import { Provider } from "react-redux";
import { store } from "./store";
import { hydrateAuth } from "./slices/authSlice";
import { useAppDispatch, useAppSelector } from "./hooks";
import { saveProfileCache } from "../features/auth/session/profileCache";
import { onUnauthorized } from "../lib/auth/sessionEvents";
import { clearSessionLocalThunk } from "./slices/authSlice";
import { isInAuthGracePeriod } from "../lib/auth/authSessionGuard";

function AuthBootstrap({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const { status, user, accountType } = useAppSelector((s) => s.auth);

  useEffect(() => {
    void dispatch(hydrateAuth());
  }, [dispatch]);

  // Keep the cold-start profile cache current.
  useEffect(() => {
    if (status === "signedIn" && user) void saveProfileCache({ user, accountType });
  }, [status, user, accountType]);

  useEffect(() => {
    return onUnauthorized(() => {
      if (isInAuthGracePeriod()) return;
      void dispatch(clearSessionLocalThunk());
    });
  }, [dispatch]);

  return <>{children}</>;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  return (
    <Provider store={store}>
      <AuthBootstrap>{children}</AuthBootstrap>
    </Provider>
  );
}
