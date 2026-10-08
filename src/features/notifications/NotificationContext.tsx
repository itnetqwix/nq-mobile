import { useQueryClient } from "@tanstack/react-query";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useAuth } from "../auth/context/AuthContext";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import {
  clearToasts as clearToastsAction,
  dismissToastById,
  pushToast,
  incrementUnreadCount,
  setToastQueue,
  setUnreadCount,
} from "../../store/slices/notificationsSlice";
import { selectToastQueue, selectUnreadCount } from "../../store/selectors";
import {
  dedupeRowsById,
  fetchNotifications,
  patchNotificationsMarkRead,
} from "../home/api/homeApi";
import { queryKeys } from "../../lib/queryKeys";
import { useSocket } from "../socket/SocketContext";
import { emitInstantLessonPhase } from "../instant-lesson/instantLessonBridge";
import { navigationRef } from "../../navigation/navigationRef";
import { presentInboxNotification } from "./inboxLocalNotification";
import { shouldDeliverNotification } from "../../lib/notifications/notificationAudience";
import { localizeNotificationCopy, localizeNotificationItem } from "../../lib/intl/notificationCopy";

/**
 * Centralised in-app notification system. Web parity with
 * `nq-frontend-main/app/components/notifications-service/*` and
 * `nq-frontend-main/app/components/notification-popup/index.jsx`:
 *
 *   • Backend socket events live on `EVENTS.PUSH_NOTIFICATIONS` (see
 *     `nq-backend-main/src/config/constance.ts`):
 *       - `'send'`     — client → server. Triggers persistence (`notifications.create`)
 *                        and a re-emit on the receiver's socket. Payload shape:
 *                        `{ title, description, senderId, receiverId, bookingInfo?, type? }`.
 *       - `'receive'`  — server → client. Single notification doc the receiver should
 *                        merge into its inbox.
 *
 *   • REST inbox lives on `/notifications` (`GET` list, `PATCH /update` mark-read).
 *
 * This provider keeps the cached inbox fresh, drives an in-app toast for every push,
 * and exposes `emitNotification()` so any screen can trigger a notification the same
 * way the website does.
 */

export const NOTIFICATION_TITLES = {
  newBookingRequest: "New Booking Request",
  sessionConfirmation: "Session Confirmation",
  sessionStarted: "Session Started",
  sessionCancellation: "Session Cancellation",
  feedbackReceived: "Feedback Received",
  friendRequestReceived: "Received Friend Request",
  gamePlanReport: "Game Plan Report",
  /** New: lifecycle coverage for the in-call experience + locker activity. */
  peerJoinedCall: "User Joined",
  peerLeftCall: "User Left",
  fiveMinutesRemaining: "5 Minutes Left",
  oneMinuteRemaining: "1 Minute Left",
  sessionEnded: "Session Ended",
  clipShared: "Video shared",
  bookingReminder: "Session Reminder",
  instantLessonAccepted: "Instant lesson accepted",
  instantLessonDeclined: "Instant lesson declined",
  instantLessonExpired: "Instant lesson expired",
  instantLessonJoinExpired: "Lesson did not start",
  refundProcessed: "Refund processed",
} as const;

/** Map known client titles → kind so receivers can apply audience gates. */
function inferEmitKind(title?: string | null): string | undefined {
  const t = String(title ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (t.includes("new booking request") || t.includes("instant lesson request")) {
    return "booking_created";
  }
  if (t === "session confirmation" || t.includes("session confirmed")) {
    return "scheduled_confirmed";
  }
  if (t === "session cancellation" || t === "session cancelled") {
    return "scheduled_cancelled";
  }
  if (t === "instant lesson accepted") return "instant_lesson_accepted";
  if (t === "instant lesson declined") return "instant_lesson_declined";
  return undefined;
}

export const NOTIFICATION_TYPES = {
  /** Keep these strings byte-identical to web `utils/constant.js` / backend `notification.enum`. */
  DEFAULT: "Default",
  PROMOTIONAL: "Promotional",
  TRANSCATIONAL: "Transcational",
} as const;

export type NotificationType =
  (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

export type IncomingNotification = {
  _id?: string;
  title: string;
  description?: string;
  /** Server timestamp. */
  createdAt?: string;
  isRead?: boolean;
  /** Web shape after backend re-emit. */
  sender?: {
    _id?: string;
    name?: string;
    profile_picture?: string | null;
  };
  /** Optional metadata that helps the receiver render a CTA / refetch a slice. */
  bookingInfo?: any;
  type?: NotificationType;
  /** True for client-only toasts that never hit the backend (peer joined,
   *  timer warning, etc.). They show in the toast stack but are not persisted
   *  to the REST inbox. */
  isLocalOnly?: boolean;
};

/** Lightweight payload accepted by `pushLocalToast`. */
export type LocalToastPayload = {
  title: string;
  description?: string;
  /** Optional sender block — purely for the toast avatar / inbox row UI. */
  sender?: IncomingNotification["sender"];
  bookingInfo?: any;
  type?: NotificationType;
  /** When true, the toast is also prepended to the in-memory inbox cache so it
   *  surfaces in the NotificationsScreen list until the next REST refresh
   *  replaces it. Default: false (toast-only). */
  persistInInbox?: boolean;
};

export type EmitNotificationPayload = {
  title: string;
  description: string;
  /** Receiver's user `_id`. */
  receiverId: string;
  /** Optional — defaults to the current user's `_id` from auth context. */
  senderId?: string;
  type?: NotificationType;
  bookingInfo?: any;
};

type NotificationContextValue = {
  /** Unread count derived from the REST cache. */
  unreadCount: number;
  /** Up to 3 most recent notifications waiting to be shown by the toast stack. */
  toastQueue: IncomingNotification[];
  /** Backwards-compatible alias for the head of the toast queue. */
  latestToast: IncomingNotification | null;
  /** Dismiss a single toast by id (or the head when no id is supplied). */
  dismissToast: (id?: string) => void;
  /** Clear every queued toast at once (e.g. when the user enters a meeting). */
  clearToasts: () => void;
  /**
   * Web-parity helper: emit `'send'` on the socket with the same payload shape the
   * website uses, so the backend persists + re-emits to the receiver.
   */
  emitNotification: (payload: EmitNotificationPayload) => boolean;
  /**
   * Client-only notification — show a toast (and optionally persist it in the
   * in-memory inbox cache) without round-tripping through the backend. Used for
   * lifecycle moments that never need a sender (peer joined the call, lesson
   * timer warning, …).
   */
  pushLocalToast: (payload: LocalToastPayload) => void;
  /** Force a refetch of the inbox + refresh the unread badge. */
  refreshInbox: () => Promise<void>;
  /**
   * Mark the first page of notifications as read (mirrors the web behaviour of marking
   * page-1 read whenever the user opens the inbox).
   */
  markFirstPageRead: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

const SOCKET_EVENT_SEND = "send";
const SOCKET_EVENT_RECEIVE = "receive";

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const { user, status, accountType } = useAuth();
  const { socket } = useSocket();

  const dispatch = useAppDispatch();
  const toastQueue = useAppSelector(selectToastQueue) as IncomingNotification[];
  const unreadCount = useAppSelector(selectUnreadCount);

  const TOAST_STACK_LIMIT = 3;
  const TOAST_DEDUPE_MS = 90_000;
  const recentToastKeysRef = useRef<Map<string, number>>(new Map());

  const toastFingerprint = useCallback((n: IncomingNotification) => {
    const bid =
      n.bookingInfo?.bookingId ??
      n.bookingInfo?.lessonId ??
      n.bookingInfo?.booking_id ??
      "";
    const kind = n.bookingInfo?.kind ?? "";
    return `${n.title}:${kind}:${bid}`;
  }, []);

  /** Generate a stable id for client-only toasts (which never come back with
   *  a server `_id`). Used as the React key + dismiss handle. */
  const localToastSeqRef = useRef(0);
  const mintLocalToastId = useCallback(() => {
    localToastSeqRef.current += 1;
    return `local-${Date.now()}-${localToastSeqRef.current}`;
  }, []);

  const pushToQueue = useCallback((next: IncomingNotification) => {
    const fp = toastFingerprint(next);
    const now = Date.now();
    const last = recentToastKeysRef.current.get(fp);
    if (last && now - last < TOAST_DEDUPE_MS) {
      return;
    }
    recentToastKeysRef.current.set(fp, now);

    dispatch(pushToast(next));
  }, [toastFingerprint, dispatch]);

  /** Keep the auth user id in a ref so socket callbacks always see the latest value. */
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = (user?._id as string) ?? null;

  const refreshInbox = useCallback(async () => {
    if (status !== "signedIn") return;
    try {
      const list = dedupeRowsById(await fetchNotifications(1, 50));
      const localized = list
        .map((row) => localizeNotificationItem(row as Record<string, unknown>))
        .filter((row) =>
          shouldDeliverNotification(
            accountType,
            (row as IncomingNotification).bookingInfo as
              | Record<string, unknown>
              | undefined,
            (row as IncomingNotification).title,
            (row as IncomingNotification).description
          )
        );
      queryClient.setQueryData(["notifications"], localized);
      const unread = localized.filter(
        (n: any) => !(n?.isRead ?? n?.is_read ?? false)
      ).length;
      dispatch(setUnreadCount(unread));
    } catch {
      /** non-blocking */
    }
  }, [queryClient, status, dispatch, accountType]);

  const markFirstPageRead = useCallback(async () => {
    dispatch(setUnreadCount(0));
    try {
      await patchNotificationsMarkRead(1);
    } finally {
      await refreshInbox();
    }
  }, [dispatch, refreshInbox]);

  /** Pull the inbox once on sign-in + on a coarse interval so badges stay reasonably current. */
  useEffect(() => {
    if (status !== "signedIn") {
      dispatch(setUnreadCount(0));
      dispatch(setToastQueue([]));
      return;
    }
    void refreshInbox();
    const id = setInterval(() => {
      void refreshInbox();
    }, 60_000);
    return () => clearInterval(id);
  }, [status, refreshInbox, dispatch]);

  /** Listen to live pushes. */
  useEffect(() => {
    if (!socket) return;

    const onReceive = (payload: IncomingNotification) => {
      if (!payload || !payload.title) return;

      const bookingInfo = (payload.bookingInfo ?? {}) as Record<string, unknown>;
      const inboxData = {
        ...bookingInfo,
        kind: bookingInfo.kind,
        category: bookingInfo.category,
        audience: bookingInfo.audience,
        title: payload.title,
        description: payload.description,
      };
      if (
        !shouldDeliverNotification(
          accountType,
          inboxData,
          payload.title,
          payload.description
        )
      ) {
        if (__DEV__) {
          console.log(
            "[notifications] dropped socket receive — audience mismatch",
            inboxData.kind ?? payload.title
          );
        }
        return;
      }

      const localized = localizeNotificationItem({
        ...payload,
        isRead: false,
      } as Record<string, unknown>) as IncomingNotification;

      let isNewInInbox = true;
      /** Mirror the web reducer: prepend to cache so the inbox stays sorted by recency. */
      queryClient.setQueryData<IncomingNotification[]>(
        ["notifications"],
        (prev) => {
          const list = prev ?? [];
          /** De-dupe by `_id` — backend may re-deliver on reconnect. */
          if (localized._id && list.some((n) => n._id === localized._id)) {
            isNewInInbox = false;
            return list;
          }
          return dedupeRowsById([localized, ...list]);
        }
      );

      if (isNewInInbox) {
        dispatch(incrementUnreadCount());
        const silent =
          String(bookingInfo.silent ?? "") === "1" ||
          String(bookingInfo.silent ?? "").toLowerCase() === "true" ||
          String(bookingInfo.kind ?? "").toLowerCase() === "session_content_grant";
        // Silent inbox rows (e.g. content unlock) skip toast + OS banner.
        if (!silent) {
          pushToQueue(localized);
          if (!localized._id) {
            void presentInboxNotification(
              localized.title,
              localized.description,
              {
                ...bookingInfo,
                kind: bookingInfo.kind ?? "inbox",
                audience: inboxData.audience,
                category: inboxData.category,
                notificationId: localized._id,
              }
            );
          }
        }
      }

      const kind = String(bookingInfo.kind ?? "").toLowerCase();
      const lessonId = String(
        bookingInfo.lessonId ?? bookingInfo.bookingId ?? bookingInfo.booking_id ?? ""
      );
      const titleLower = localized.title?.toLowerCase() ?? "";

      const isTraineeAccount = accountType === "Trainee";
      if (
        isTraineeAccount &&
        (kind === "instant_lesson_accepted" ||
          titleLower.includes("instant lesson accepted"))
      ) {
        if (lessonId && navigationRef.isReady()) {
          (navigationRef as { navigate: (name: string, params: object) => void }).navigate(
            "Meeting",
            { lessonId }
          );
        }
      } else if (
        kind === "instant_lesson_request" ||
        titleLower.includes("instant lesson request")
      ) {
        /* session cache refresh handled by SocketQueryInvalidationBridge */
      } else if (
        kind === "instant_lesson_declined" ||
        kind === "instant_lesson_join_expired" ||
        kind === "instant_lesson_join_expired_trainer" ||
        kind === "instant_lesson_accept_expired" ||
        kind === "instant_lesson_accept_expired_trainer" ||
        kind === "scheduled_cancelled" ||
        kind === "scheduled_cancelled_trainer" ||
        kind === "scheduled_late_cancel_trainer" ||
        kind === "scheduled_late_cancel_trainee" ||
        kind === "coach_cancellation_fine" ||
        kind === "scheduled_unconfirmed_expired" ||
        kind === "scheduled_unconfirmed_expired_trainer" ||
        kind === "scheduled_overlap_superseded" ||
        kind === "scheduled_overlap_superseded_trainer"
      ) {
        /* wallet/session refresh handled by SocketQueryInvalidationBridge */
      }

      const t = localized.title?.toLowerCase() ?? "";
      if (t.includes("friend")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.friends.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
      }
    };

    socket.on(SOCKET_EVENT_RECEIVE, onReceive);

    const onInstantPhase = (data: {
      lessonId?: string;
      phase?: string;
      refundReason?: string;
    }) => {
      emitInstantLessonPhase(data);
    };

    socket.on("INSTANT_LESSON_PHASE", onInstantPhase);

    return () => {
      socket.off(SOCKET_EVENT_RECEIVE, onReceive);
      socket.off("INSTANT_LESSON_PHASE", onInstantPhase);
    };
  }, [socket, queryClient, pushToQueue, dispatch, accountType]);

  const emitNotification = useCallback(
    (payload: EmitNotificationPayload): boolean => {
      if (!socket || !socket.connected) {
        if (__DEV__) {
          console.warn(
            "[notifications] socket not connected — cannot emit",
            payload.title
          );
        }
        return false;
      }
      const senderId = payload.senderId ?? userIdRef.current ?? undefined;
      if (!senderId) return false;
      socket.emit(SOCKET_EVENT_SEND, {
        title: payload.title,
        description: payload.description,
        senderId,
        receiverId: payload.receiverId,
        type: payload.type ?? NOTIFICATION_TYPES.DEFAULT,
        bookingInfo: {
          ...(payload.bookingInfo ?? {}),
          // Ensure receivers can gate by role when kind was omitted by callers.
          kind:
            (payload.bookingInfo as Record<string, unknown> | undefined)?.kind ??
            inferEmitKind(payload.title),
          audience:
            (payload.bookingInfo as Record<string, unknown> | undefined)?.audience ??
            undefined,
        },
      });
      return true;
    },
    [socket]
  );

  const dismissToast = useCallback(
    (id?: string) => {
      dispatch(dismissToastById(id));
    },
    [dispatch]
  );

  const clearToasts = useCallback(() => {
    dispatch(clearToastsAction());
  }, [dispatch]);

  const pushLocalToast = useCallback(
    (payload: LocalToastPayload) => {
      const senderId = userIdRef.current ?? undefined;
      const localId = mintLocalToastId();
      const next = localizeNotificationItem({
        _id: localId,
        title: payload.title,
        description: payload.description,
        createdAt: new Date().toISOString(),
        isRead: false,
        sender: payload.sender,
        bookingInfo: payload.bookingInfo,
        type: payload.type ?? NOTIFICATION_TYPES.DEFAULT,
        isLocalOnly: true,
      } as Record<string, unknown>) as IncomingNotification;
      pushToQueue(next);
      if (payload.persistInInbox) {
        queryClient.setQueryData<IncomingNotification[]>(
          ["notifications"],
          (prev) => {
            const list = prev ?? [];
            return dedupeRowsById([next, ...list]);
          }
        );
        dispatch(incrementUnreadCount());
      }
      if (__DEV__ && !senderId) {
        // no-op — local toasts are valid even without a signed-in user
      }
    },
    [pushToQueue, queryClient, mintLocalToastId]
  );

  const latestToast = toastQueue.length > 0 ? toastQueue[toastQueue.length - 1] : null;

  const value = useMemo<NotificationContextValue>(
    () => ({
      unreadCount,
      toastQueue,
      latestToast,
      dismissToast,
      clearToasts,
      emitNotification,
      pushLocalToast,
      refreshInbox,
      markFirstPageRead,
    }),
    [
      unreadCount,
      toastQueue,
      latestToast,
      dismissToast,
      clearToasts,
      emitNotification,
      pushLocalToast,
      refreshInbox,
      markFirstPageRead,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationProvider");
  }
  return ctx;
}
