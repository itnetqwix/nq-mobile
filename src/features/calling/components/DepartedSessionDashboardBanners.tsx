import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/context/AuthContext";
import {
  fetchSessionDepartureStatus,
  isSessionEndedFromDeparture,
} from "../../home/api/homeApi";
import { getOtherParty, isSessionInProgress } from "../../../lib/sessions/sessionUtils";
import { shouldOfferSessionRating } from "../../../lib/sessions/shouldOfferSessionRating";
import { hasViewerRated } from "../../../lib/sessions/sessionRatingUtils";
import {
  confirmViewerRated,
  peekPendingSessionRating,
  stashPendingSessionRating,
} from "../postSessionRatingStore";
import {
  clearDepartedStaySession,
  peekDepartedStaySession,
} from "../departedStaySessionStore";
import { setLastInterruptedSession } from "../callRejoinStore";
import { useActiveCallSessionId } from "../activeCallRegistry";
import { PostSessionRatingBanner } from "../../sessions/components/PostSessionRatingBanner";
import { SessionRejoinReminderBanner } from "./SessionRejoinReminderBanner";
import { TipPromptBanner } from "../../tips/TipPromptBanner";
import { shouldOfferTipPrompt } from "../../tips/tipEligibility";
import { queryKeys } from "../../../lib/queryKeys";

type Props = {
  activeSessions: Array<Record<string, unknown>>;
  completedSessions: Array<Record<string, unknown>>;
  accountType: string | null;
  isTrainer: boolean;
};

/**
 * Off-meeting UX when the initiator left but the partner chose Stay (QA #7 / #25).
 * - Rejoin reminder while the booked window is still open
 * - Post-call rating once booked end passes or the server marks the session ended
 */
export function DepartedSessionDashboardBanners({
  activeSessions,
  completedSessions,
  accountType,
  isTrainer,
}: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const myUserId = String((user as { _id?: string })?._id ?? "");
  const activeCallSessionId = useActiveCallSessionId();
  const [pendingRatingId, setPendingRatingId] = useState<string | null>(null);
  const [bookedEndSessionIds, setBookedEndSessionIds] = useState<string[]>([]);
  const [departedStaySessionId, setDepartedStaySessionId] = useState<string | null>(null);
  const [locallyRatedIds, setLocallyRatedIds] = useState<string[]>([]);

  useEffect(() => {
    void peekPendingSessionRating().then(setPendingRatingId);
    void peekDepartedStaySession().then(setDepartedStaySessionId);
  }, []);

  // Drop forced pending IDs already rated in the DB (stale list rows / other device).
  useEffect(() => {
    const ids = new Set<string>();
    if (pendingRatingId) ids.add(pendingRatingId);
    for (const id of bookedEndSessionIds) ids.add(id);
    if (ids.size === 0) return;
    let cancelled = false;
    void (async () => {
      const rated: string[] = [];
      for (const id of ids) {
        if ((await confirmViewerRated(id, isTrainer)) === true) rated.push(id);
      }
      if (cancelled || rated.length === 0) return;
      setLocallyRatedIds((prev) => [...new Set([...prev, ...rated])]);
      if (pendingRatingId && rated.includes(pendingRatingId)) {
        setPendingRatingId(null);
      }
      setBookedEndSessionIds((prev) => prev.filter((id) => !rated.includes(id)));
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingRatingId, bookedEndSessionIds, isTrainer]);

  const pollSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of activeSessions) {
      const id = String(session._id ?? session.id ?? "");
      if (id) ids.add(id);
    }
    if (departedStaySessionId) ids.add(departedStaySessionId);
    return [...ids];
  }, [activeSessions, departedStaySessionId]);

  useEffect(() => {
    if (!myUserId || pollSessionIds.length === 0) return;
    let cancelled = false;

    const poll = async () => {
      for (const sessionId of pollSessionIds) {
        try {
          const res = await fetchSessionDepartureStatus(sessionId);
          if (cancelled) return;
          const dep = res?.departure;
          const isDepartedLeaver =
            !!dep?.initiatedByUserId && String(dep.initiatedByUserId) === myUserId;
          const partnerStayed = !!dep?.stayedActiveAt && !dep?.pendingForUserId;

          if (isDepartedLeaver && partnerStayed) {
            setLastInterruptedSession(null);
            setDepartedStaySessionId(sessionId);
          }

          if (!isDepartedLeaver || !partnerStayed) continue;

          const bookedEndMs = dep?.bookedEndAt
            ? new Date(dep.bookedEndAt).getTime()
            : NaN;
          const bookedEnded =
            Number.isFinite(bookedEndMs) && Date.now() >= bookedEndMs;
          const sessionEnded = isSessionEndedFromDeparture(res);

          if (bookedEnded || sessionEnded) {
            if ((await confirmViewerRated(sessionId, isTrainer)) === true) {
              await clearDepartedStaySession();
              if (cancelled) return;
              setDepartedStaySessionId(null);
              continue;
            }
            await stashPendingSessionRating(sessionId);
            await clearDepartedStaySession();
            if (cancelled) return;
            setPendingRatingId(sessionId);
            setDepartedStaySessionId(null);
            setBookedEndSessionIds((prev) =>
              prev.includes(sessionId) ? prev : [...prev, sessionId]
            );
            void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.upcoming });
            void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.completed });
          }
        } catch {
          /* poll errors are non-fatal */
        }
      }
    };

    void poll();
    const id = setInterval(() => void poll(), 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pollSessionIds, myUserId, queryClient, isTrainer]);

  const inProgressActive = useMemo(
    () => activeSessions.filter((s) => isSessionInProgress(s)),
    [activeSessions]
  );

  const rejoinSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of inProgressActive) {
      const id = String(session._id ?? session.id ?? "");
      if (id) ids.add(id);
    }
    if (departedStaySessionId) ids.add(departedStaySessionId);
    if (activeCallSessionId) ids.delete(activeCallSessionId);
    return [...ids];
  }, [inProgressActive, departedStaySessionId, activeCallSessionId]);

  const clearForcedRating = useCallback((sessionId: string) => {
    setLocallyRatedIds((prev) =>
      prev.includes(sessionId) ? prev : [...prev, sessionId]
    );
    setPendingRatingId((prev) => (prev === sessionId ? null : prev));
    setBookedEndSessionIds((prev) => prev.filter((id) => id !== sessionId));
  }, []);

  const ratingSessions = useMemo(() => {
    const merged = [...completedSessions, ...inProgressActive];
    const byId = new Map<string, Record<string, unknown>>();
    for (const s of merged) {
      const id = String(s._id ?? s.id ?? "");
      if (id) byId.set(id, s);
    }

    const out: Record<string, unknown>[] = [];
    const push = (s: Record<string, unknown> | null | undefined) => {
      if (!s) return;
      const id = String(s._id ?? s.id ?? "");
      if (!id || out.some((x) => String(x._id ?? x.id) === id)) return;
      if (locallyRatedIds.includes(id)) return;
      if (hasViewerRated(s, isTrainer)) return;
      out.push(s);
    };

    if (pendingRatingId && byId.has(pendingRatingId)) {
      push(byId.get(pendingRatingId));
    }

    for (const s of merged) {
      if (shouldOfferSessionRating(s, isTrainer, { activeSessions: inProgressActive })) {
        push(s);
      }
    }

    for (const id of bookedEndSessionIds) {
      push(byId.get(id));
    }

    return out;
  }, [
    bookedEndSessionIds,
    completedSessions,
    inProgressActive,
    isTrainer,
    locallyRatedIds,
    pendingRatingId,
  ]);

  // Server-verify candidates so a stale persisted row can't become the auto-opened first banner.
  const ratingIdsKey = ratingSessions.map((s) => String(s._id ?? s.id ?? "")).join(",");
  useEffect(() => {
    const ids = ratingIdsKey ? ratingIdsKey.split(",") : [];
    if (ids.length === 0) return;
    let cancelled = false;
    void Promise.all(
      ids.map(async (id) => ((await confirmViewerRated(id, isTrainer)) === true ? id : null))
    ).then((results) => {
      const rated = results.filter((id): id is string => !!id);
      if (cancelled || rated.length === 0) return;
      setLocallyRatedIds((prev) => [...new Set([...prev, ...rated])]);
    });
    return () => {
      cancelled = true;
    };
  }, [ratingIdsKey, isTrainer]);

  // One tip nudge at a time, and only when nothing more urgent (rejoin, rating) is showing.
  const tipPromptSession = useMemo(() => {
    if (isTrainer || ratingSessions.length > 0 || rejoinSessionIds.length > 0) return null;
    if (inProgressActive.length > 0) return null;
    return completedSessions.find((s) => shouldOfferTipPrompt(s, false)) ?? null;
  }, [isTrainer, ratingSessions, rejoinSessionIds, inProgressActive, completedSessions]);

  return (
    <>
      {rejoinSessionIds.map((sessionId) => {
        const session =
          inProgressActive.find(
            (s) => String(s._id ?? s.id ?? "") === sessionId
          ) ?? null;
        const party = session ? getOtherParty(session, isTrainer) : null;
        return (
          <SessionRejoinReminderBanner
            key={`departed-rejoin-${sessionId}`}
            sessionId={sessionId}
            partnerName={party?.fullname || party?.fullName}
          />
        );
      })}
      {ratingSessions.map((ratingSession, index) => {
        const ratingParty = getOtherParty(ratingSession, isTrainer);
        const sid = String(ratingSession._id ?? ratingSession.id ?? "");
        return (
          <PostSessionRatingBanner
            key={`rate-${sid}`}
            session={ratingSession}
            accountType={accountType}
            otherPartyName={ratingParty?.fullname || ratingParty?.fullName}
            activeSessions={inProgressActive}
            pendingStashSessionId={pendingRatingId}
            autoOpen={index === 0}
            lockUntilRated
            onRated={clearForcedRating}
          />
        );
      })}
      {tipPromptSession ? (
        <TipPromptBanner
          key={`tip-${String(tipPromptSession._id ?? tipPromptSession.id ?? "")}`}
          sessionId={String(tipPromptSession._id ?? tipPromptSession.id ?? "")}
          trainerName={(() => {
            const p = getOtherParty(tipPromptSession, false);
            return p?.fullname || p?.fullName;
          })()}
        />
      ) : null}
    </>
  );
}
