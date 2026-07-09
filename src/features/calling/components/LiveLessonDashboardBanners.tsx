import React from "react";
import { CallRejoinBanner } from "./CallRejoinBanner";
import { DepartedSessionDashboardBanners } from "./DepartedSessionDashboardBanners";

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
 */
export function LiveLessonDashboardBanners(props: Props) {
  return (
    <>
      <CallRejoinBanner />
      <DepartedSessionDashboardBanners {...props} />
    </>
  );
}
