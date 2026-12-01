import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { AccountType } from "../constants/accountType";
import { getActiveCallLesson } from "../features/calling/callRejoinStore";
import type { RootState } from "../store/store";
import {
  onlineListHasUserId,
  presenceChangedUserId,
  type PresencePayload,
} from "./presence/ingestPresencePayload";
import { queryKeys } from "./queryKeys";

/** Lazy read avoids store ↔ queryInvalidation require cycle at module init. */
function readAuthAccountType(): RootState["auth"]["accountType"] {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { store } = require("../store/store") as typeof import("../store/store");
  return store.getState().auth.accountType;
}

/**
 * Presence green dots come from socket (`useOnlinePresence`).
 * REST online lists sync only when a presence change needs card data
 * (new online id not in cache / offline id still listed).
 */
const PRESENCE_LIST_SYNC_DEBOUNCE_MS = 400;
const SOCKET_RECONNECT_FRESH_MS = 30_000;
/** Batch invalidations so one socket burst → one refetch wave, not N parallel refetches. */
const INVALIDATION_COALESCE_MS = 2_000;

let presenceListSyncTimer: ReturnType<typeof setTimeout> | null = null;
let presenceListSyncClient: QueryClient | null = null;
let presenceListSyncForce = false;
let lastPresenceOnlineHash: string | null = null;

let coalesceClient: QueryClient | null = null;
let coalesceTimer: ReturnType<typeof setTimeout> | null = null;
const coalesceKeys = new Map<string, QueryKey>();

function queryKeyId(key: QueryKey): string {
  return JSON.stringify(key);
}

function queryRecentlyFetched(
  queryClient: QueryClient,
  queryKey: readonly unknown[]
): boolean {
  const query = queryClient.getQueryCache().find({ queryKey });
  if (!query?.state.dataUpdatedAt) return false;
  return Date.now() - query.state.dataUpdatedAt < SOCKET_RECONNECT_FRESH_MS;
}

/** Schedule invalidation; duplicates within the coalesce window merge into one flush. */
function scheduleInvalidate(queryClient: QueryClient, queryKey: QueryKey): void {
  coalesceClient = queryClient;
  coalesceKeys.set(queryKeyId(queryKey), queryKey);
  if (coalesceTimer) return;
  coalesceTimer = setTimeout(() => {
    coalesceTimer = null;
    const client = coalesceClient;
    const keys = [...coalesceKeys.values()];
    coalesceKeys.clear();
    coalesceClient = null;
    if (!client) return;
    for (const key of keys) {
      void client.invalidateQueries({ queryKey: key });
    }
  }, INVALIDATION_COALESCE_MS);
}

function invalidateQueryIfStale(
  queryClient: QueryClient,
  queryKey: readonly unknown[]
): void {
  if (!queryRecentlyFetched(queryClient, queryKey)) {
    scheduleInvalidate(queryClient, queryKey as QueryKey);
  }
}

function cachedOnlineListsHaveUser(
  queryClient: QueryClient,
  userId: string
): boolean {
  return (
    onlineListHasUserId(
      queryClient.getQueryData(queryKeys.presence.bookExpertOnline),
      userId
    ) ||
    onlineListHasUserId(
      queryClient.getQueryData(queryKeys.presence.onlineUsers),
      userId
    )
  );
}

function schedulePresenceListSync(queryClient: QueryClient, force: boolean): void {
  presenceListSyncForce = presenceListSyncForce || force;
  presenceListSyncClient = queryClient;
  if (presenceListSyncTimer) clearTimeout(presenceListSyncTimer);
  presenceListSyncTimer = setTimeout(() => {
    presenceListSyncTimer = null;
    const client = presenceListSyncClient;
    const forceSync = presenceListSyncForce;
    presenceListSyncClient = null;
    presenceListSyncForce = false;
    if (!client) return;

    // Trainers: student green dots are socket-only; no online-experts list to sync.
    if (readAuthAccountType() === AccountType.TRAINER) return;

    if (forceSync) {
      scheduleInvalidate(client, queryKeys.presence.bookExpertOnline);
      scheduleInvalidate(client, queryKeys.presence.onlineUsers);
      return;
    }
    invalidateQueryIfStale(client, queryKeys.presence.bookExpertOnline);
    invalidateQueryIfStale(client, queryKeys.presence.onlineUsers);
  }, PRESENCE_LIST_SYNC_DEBOUNCE_MS);
}

/** Session list tabs only — never `sessions.all` (that prefix refetches every cached lesson row). */
export function invalidateSessions(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.sessions.upcoming);
  scheduleInvalidate(queryClient, queryKeys.sessions.list("confirmed"));
  scheduleInvalidate(queryClient, queryKeys.sessions.list("cancelled"));
  scheduleInvalidate(queryClient, queryKeys.sessions.list("booked"));
  scheduleInvalidate(queryClient, queryKeys.sessions.completed);
  scheduleInvalidate(queryClient, queryKeys.scheduledMeetings);
  scheduleInvalidate(queryClient, queryKeys.friends.all);
}

/** Locker session recordings / game plans (`queryKeys.locker.reports` + mode suffix). */
export function invalidateLockerReports(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.locker.reports);
}

/**
 * Confirm / decline / cancel must refresh lists immediately so trainer + trainee
 * tabs (including Cancelled) don't sit on stale data for the 2s coalesce window.
 */
export function invalidateSessionsNow(queryClient: QueryClient): void {
  invalidateSessions(queryClient);
  flushScheduledInvalidationsForTests(queryClient);
}

/** Optimistically merge session fields into every cached session list (instant accept / confirm). */
export function patchSessionInQueryCaches(
  queryClient: QueryClient,
  lessonId: string,
  patch: Record<string, unknown>
): void {
  if (!lessonId) return;
  queryClient.setQueriesData(
    {
      predicate: (query) =>
        query.queryKey[0] === queryKeys.sessions.all[0] ||
        query.queryKey[0] === queryKeys.scheduledMeetings[0],
    },
    (old: unknown) => {
      if (!Array.isArray(old)) return old;
      let changed = false;
      const next = old.map((row: Record<string, unknown>) => {
        const id = String(row._id ?? row.id ?? "");
        if (id !== lessonId) return row;
        changed = true;
        return { ...row, ...patch };
      });
      return changed ? next : old;
    }
  );
}

/**
 * Drop a session from list caches (decline / cancel). Prefer this over a status
 * patch so Upcoming cannot keep showing the row if a stale refetch races in.
 */
export function removeSessionFromQueryCaches(
  queryClient: QueryClient,
  lessonId: string
): void {
  if (!lessonId) return;
  queryClient.setQueriesData(
    {
      predicate: (query) =>
        query.queryKey[0] === queryKeys.sessions.all[0] ||
        query.queryKey[0] === queryKeys.scheduledMeetings[0],
    },
    (old: unknown) => {
      if (!Array.isArray(old)) return old;
      const next = old.filter(
        (row: Record<string, unknown>) =>
          String(row._id ?? row.id ?? "") !== lessonId
      );
      return next.length === old.length ? old : next;
    }
  );
}

/** Cancel in-flight session list fetches so a stale response cannot undo an optimistic update. */
export async function cancelSessionListQueries(
  queryClient: QueryClient
): Promise<void> {
  await queryClient.cancelQueries({ queryKey: queryKeys.sessions.all });
  await queryClient.cancelQueries({ queryKey: queryKeys.scheduledMeetings });
}

/** Insert or merge a session row so dashboards update before refetch (schedule book). */
export function upsertSessionInQueryCaches(
  queryClient: QueryClient,
  session: Record<string, unknown>
): void {
  const lessonId = String(session._id ?? session.id ?? "");
  if (!lessonId) return;
  queryClient.setQueriesData(
    {
      predicate: (query) =>
        query.queryKey[0] === queryKeys.sessions.all[0] ||
        query.queryKey[0] === queryKeys.scheduledMeetings[0],
    },
    (old: unknown) => {
      if (!Array.isArray(old)) return [session];
      const idx = old.findIndex(
        (row: Record<string, unknown>) =>
          String(row._id ?? row.id ?? "") === lessonId
      );
      if (idx >= 0) {
        const next = [...old];
        next[idx] = { ...next[idx], ...session };
        return next;
      }
      return [session, ...old];
    }
  );
}

export function invalidateWallet(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.wallet.balance);
  scheduleInvalidate(queryClient, queryKeys.wallet.earnings);
}

export function invalidateFriends(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.friends.requests);
}

export function invalidateChats(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.chats.conversations);
}

export function invalidatePresence(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.presence.onlineUsers);
  scheduleInvalidate(queryClient, queryKeys.presence.bookExpertOnline);
}

export function invalidateTrainerSchedule(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.trainer.schedule);
}

export function invalidateLocker(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.locker.myClips);
  scheduleInvalidate(queryClient, queryKeys.locker.sharedClips);
}

export function invalidateNotifications(queryClient: QueryClient): void {
  scheduleInvalidate(queryClient, queryKeys.notifications.all);
}

/** After booking / timer / extension socket events. */
export function invalidateOnBookingSocketEvent(queryClient: QueryClient): void {
  invalidateSessions(queryClient);
  invalidateTrainerSchedule(queryClient);
  invalidateWallet(queryClient);
}

/** @deprecated Alias — use invalidateSessions or invalidateOnBookingSocketEvent */
export function invalidateOnSessionSocketEvent(queryClient: QueryClient): void {
  invalidateSessions(queryClient);
}

/** After wallet-related booking events. */
export function invalidateOnWalletSocketEvent(queryClient: QueryClient): void {
  invalidateWallet(queryClient);
}

/**
 * Presence-only: live dots are socket-driven; REST sync is gap-based.
 * Does not refetch recent trainees/trainers on every connect ping.
 */
export function invalidateOnPresenceSocketEvent(
  queryClient: QueryClient,
  payload?: PresencePayload
): void {
  const onlineHash = payload?.user
    ? Object.keys(payload.user as Record<string, unknown>)
        .sort()
        .join(",")
    : null;
  if (onlineHash && onlineHash === lastPresenceOnlineHash) {
    return;
  }
  if (onlineHash) lastPresenceOnlineHash = onlineHash;

  const uid = presenceChangedUserId(payload);
  if (!uid) return;

  const status =
    typeof payload?.status === "string" ? payload.status.toLowerCase() : "";
  const online = status !== "offline";
  const haveCard = cachedOnlineListsHaveUser(queryClient, uid);

  if (online && !haveCard) {
    schedulePresenceListSync(queryClient, true);
    return;
  }
  if (!online && haveCard) {
    schedulePresenceListSync(queryClient, false);
  }
}

/** Banners, tips, legal, blogs, FAQ — after `CMS_UPDATED` socket broadcast. */
export function invalidateContent(queryClient: QueryClient): void {
  if (getActiveCallLesson()) return;
  void queryClient.refetchQueries({ queryKey: queryKeys.content.all, type: "active" });
}

export function invalidateForSocketEvent(
  queryClient: QueryClient,
  event: string,
  payload?: unknown
): void {
  if (typeof event !== "string" || !event) return;

  if (event === "CMS_UPDATED") {
    invalidateContent(queryClient);
    return;
  }

  const sessionEvents = [
    "LESSON_TIME_ENDED",
    "LESSON_TIMER_EXTENDED",
    "SESSION_EXTENSION_APPLIED",
    "SESSION_EXTENSION_REQUESTED",
    "SESSION_EXTENSION_ACCEPTED",
    "SESSION_EXTENSION_REJECTED",
    "SESSION_EXTENSION_CANCELLED",
    "SESSION_EXTENSION_EXPIRED",
    "BOOKING_CREATED",
    "BOOKING_UPDATED",
    "BOOKING_STATUS_UPDATED",
    "BOOKING_CANCELLED",
    "INSTANT_LESSON_PHASE",
  ];
  const walletEvents = ["BOOKING_CREATED", "BOOKING_STATUS_UPDATED", "INSTANT_LESSON_PHASE"];
  const presenceEvents = ["userStatus", "onlineUser"];

  if (sessionEvents.includes(event)) {
    // Optimistic drop when status/phase is already terminal so Upcoming
    // cannot keep a declined row while the refetch is in flight.
    const p =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : null;
    const bookingId = String(p?.bookingId ?? p?.lessonId ?? p?._id ?? "");
    const status = String(p?.status ?? "").toLowerCase();
    const phase = String(p?.phase ?? p?.instant_phase ?? "").toLowerCase();
    const isTerminalCancel =
      status === "canceled" ||
      status === "cancelled" ||
      status === "cancel" ||
      phase === "cancelled";
    if (bookingId && isTerminalCancel) {
      removeSessionFromQueryCaches(queryClient, bookingId);
    }
    invalidateOnBookingSocketEvent(queryClient);
  }
  if (walletEvents.includes(event)) {
    invalidateOnWalletSocketEvent(queryClient);
  }
  if (presenceEvents.includes(event)) {
    invalidateOnPresenceSocketEvent(
      queryClient,
      payload as PresencePayload | undefined
    );
  }
  if (event.includes("friend")) {
    scheduleInvalidate(queryClient, queryKeys.friends.requests);
  }
  if (event === "receive" || event === "notification") {
    invalidateNotifications(queryClient);
  }
}

/** Refresh after socket reconnect — skip queries fetched within the last 30s. */
export function invalidateOnSocketReconnect(queryClient: QueryClient): void {
  if (presenceListSyncTimer) {
    clearTimeout(presenceListSyncTimer);
    presenceListSyncTimer = null;
    presenceListSyncClient = null;
    presenceListSyncForce = false;
  }

  invalidateQueryIfStale(queryClient, queryKeys.sessions.upcoming);

  const accountType = readAuthAccountType();
  if (accountType === AccountType.TRAINEE) {
    invalidateQueryIfStale(queryClient, queryKeys.presence.bookExpertOnline);
    invalidateQueryIfStale(queryClient, queryKeys.presence.onlineUsers);
    invalidateQueryIfStale(queryClient, queryKeys.trainee.favorites);
  }
  if (accountType === AccountType.TRAINER) {
    invalidateQueryIfStale(queryClient, queryKeys.presence.recentTrainees);
    invalidateQueryIfStale(queryClient, queryKeys.wallet.earnings);
    invalidateQueryIfStale(queryClient, queryKeys.trainer.slots);
  }

  invalidateQueryIfStale(queryClient, queryKeys.chats.conversations);
}

/** Test helper — flush pending coalesced invalidations immediately. */
export function flushScheduledInvalidationsForTests(queryClient: QueryClient): void {
  if (coalesceTimer) {
    clearTimeout(coalesceTimer);
    coalesceTimer = null;
  }
  for (const key of coalesceKeys.values()) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
  coalesceKeys.clear();
  coalesceClient = null;
}
