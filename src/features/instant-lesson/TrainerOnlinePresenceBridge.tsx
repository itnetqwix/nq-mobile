/**
 * Trainer online presence vs app lifecycle:
 * - Background (home button): server grace keeps trainer visible up to 1 hour.
 * - Force-kill from app switcher: server auto-starts the same grace on socket drop.
 * - Reopen within 1 hour: clears grace and restores live presence via socket.
 */

import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useAuth } from "../auth/context/AuthContext";
import { AccountType } from "../../constants/accountType";
import { getCurrentUser } from "../auth/api/authApi";
import {
  clearOnlineBackgroundGrace,
  setOnlineAvailability,
  setOnlineBackgroundGrace,
} from "../home/api/homeApi";
import { resolveShowAsOnline } from "../../lib/user/resolveShowAsOnline";
import { useSocket } from "../socket/SocketContext";
import {
  cancelTrainerOnlineGraceNotifications,
  scheduleTrainerOnlineGraceNotifications,
} from "./trainerOnlineGraceNotifications";
import {
  TRAINER_ONLINE_GRACE_MS,
  TRAINER_ONLINE_GRACE_WARNING_MS,
} from "./trainerOnlineGraceConstants";

export { TRAINER_ONLINE_GRACE_MS, TRAINER_ONLINE_GRACE_WARNING_MS };

export function TrainerOnlinePresenceBridge() {
  const { status, accountType, user, patchUser } = useAuth();
  const { socket } = useSocket();
  const wantsOnlineRef = useRef(false);
  const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState ?? "active") as AppStateStatus,
  );
  const graceSyncRef = useRef(false);

  const isTrainer = accountType === AccountType.TRAINER && status === "signedIn";

  useEffect(() => {
    wantsOnlineRef.current = isTrainer && resolveShowAsOnline(user);
  }, [isTrainer, user]);

  const clearGraceTimer = () => {
    if (graceTimerRef.current) {
      clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
    }
  };

  const syncShowAsOnlineFromServer = async () => {
    try {
      const me = await getCurrentUser({ skipAuthSignOut: true });
      if (!me) return;
      const serverOnline = resolveShowAsOnline(me as Record<string, unknown>);
      if (serverOnline !== resolveShowAsOnline(user)) {
        patchUser({ showAsOnline: serverOnline });
      }
    } catch {
      /* non-blocking */
    }
  };

  const markOffline = () => {
    if (!wantsOnlineRef.current) return;
    void (async () => {
      try {
        await setOnlineAvailability(false);
        patchUser({ showAsOnline: false });
      } catch {
        /* best effort — server cron may have already expired grace */
        patchUser({ showAsOnline: false });
      }
    })();
  };

  const scheduleOfflineAfterGrace = () => {
    if (!wantsOnlineRef.current) return;
    clearGraceTimer();
    graceTimerRef.current = setTimeout(() => {
      graceTimerRef.current = null;
      markOffline();
    }, TRAINER_ONLINE_GRACE_MS);
  };

  const syncBackgroundGrace = async () => {
    if (!wantsOnlineRef.current || graceSyncRef.current) return;
    graceSyncRef.current = true;
    try {
      await setOnlineBackgroundGrace(60);
      await scheduleTrainerOnlineGraceNotifications();
      scheduleOfflineAfterGrace();
    } catch {
      scheduleOfflineAfterGrace();
      await scheduleTrainerOnlineGraceNotifications().catch(() => undefined);
    } finally {
      graceSyncRef.current = false;
    }
  };

  const syncForegroundGrace = async () => {
    clearGraceTimer();
    await cancelTrainerOnlineGraceNotifications().catch(() => undefined);
    try {
      await clearOnlineBackgroundGrace();
    } catch {
      /* non-blocking */
    }
    await syncShowAsOnlineFromServer();
  };

  useEffect(() => {
    if (!isTrainer) {
      clearGraceTimer();
      void cancelTrainerOnlineGraceNotifications().catch(() => undefined);
      return;
    }

    const sub = AppState.addEventListener("change", (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;

      if (next === "active") {
        void syncForegroundGrace();
        return;
      }

      if (
        wantsOnlineRef.current &&
        (next === "background" || next === "inactive") &&
        prev === "active"
      ) {
        void syncBackgroundGrace();
      }
    });

    return () => sub.remove();
  }, [isTrainer]);

  useEffect(() => {
    if (!socket || !isTrainer) return;

    const onGraceExpired = () => {
      if (!wantsOnlineRef.current) return;
      clearGraceTimer();
      void cancelTrainerOnlineGraceNotifications().catch(() => undefined);
      patchUser({ showAsOnline: false });
      wantsOnlineRef.current = false;
    };

    socket.on("trainerOnlineGraceExpired", onGraceExpired);
    return () => {
      socket.off("trainerOnlineGraceExpired", onGraceExpired);
    };
  }, [socket, isTrainer, patchUser]);

  useEffect(() => {
    if (status !== "signedOut") return;
    clearGraceTimer();
    void cancelTrainerOnlineGraceNotifications().catch(() => undefined);
    // ponytail: never hit authenticated grace / availability APIs while signed out —
    // they 401 and the global interceptor clears/refreshes mid-login (iOS hang).
    wantsOnlineRef.current = false;
  }, [status]);

  return null;
}
