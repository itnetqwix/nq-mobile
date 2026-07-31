import React, { useMemo } from "react";
import { View } from "react-native";
import { CallRejoinBanner } from "./CallRejoinBanner";
import { DepartedSessionDashboardBanners } from "./DepartedSessionDashboardBanners";
import { SessionEarlyEndActions } from "../../sessions/components/SessionEarlyEndActions";
import { canPromptEarlySessionEnd } from "../../../lib/sessions/sessionUtils";
import { space } from "../../../theme";

type Props = {
  activeSessions: Array<Record<string, unknown>>;
  completedSessions: Array<Record<string, unknown>>;
  accountType: string | null;
  isTrainer: boolean;
};

/**
 * All off-meeting live-lesson banners:
 * - Unexpected disconnect → CallRejoinBanner (QA #15)
 * - Partner stayed after departure → rejoin + post-call (QA #7 / #25)
 * - Left meeting without ending → SessionEarlyEndActions (rejoin or end)
 */
export function LiveLessonDashboardBanners(props: Props) {
  const { activeSessions, isTrainer } = props;

  const openSessions = useMemo(() => {
    return activeSessions.filter((s) => canPromptEarlySessionEnd(s, isTrainer));
  }, [activeSessions, isTrainer]);

  return (
    <>
      <CallRejoinBanner />
      <DepartedSessionDashboardBanners {...props} />
      {openSessions.length > 0 ? (
        <View style={{ gap: space.sm, marginBottom: space.sm }}>
          {openSessions.map((session) => (
            <SessionEarlyEndActions
              key={String(session._id ?? session.id)}
              session={session}
              isTrainer={isTrainer}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}
