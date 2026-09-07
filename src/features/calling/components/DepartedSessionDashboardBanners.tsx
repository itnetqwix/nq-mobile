import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/context/AuthContext";
import {
  fetchSessionDepartureStatus,
  isSessionEndedFromDeparture,
} from "../../home/api/homeApi";
import { getOtherParty, isSessionInProgress } from "../../../lib/sessions/sessionUtils";
import { shouldOfferSessionRating } from "../../../lib/sessions/shouldOfferSessionRating";
import {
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

  useEffect(() => {
    void peekPendingSessionRating().then(setPendingRatingId);
    void peekDepartedStaySession().then(setDepartedStaySessionId);
  }, []);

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
  }, [pollSessionIds, myUserId, queryClient]);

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
    pendingRatingId,
  ]);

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
        const ratingParty = getOtherParty(ratingSession, isTrainer)
        const sid = String(ratingSession._id ?? ratingSession.id ?? "")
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
          />
        )
      })}
    </>
  );
}
