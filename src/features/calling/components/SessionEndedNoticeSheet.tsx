/**
 * Shown to the party who did *not* end the lesson: who ended it, the reason they
 * gave, a place to add their own account of it, and a report shortcut.
 * Reuses `EarlyEndReasonModal` so there is one reason-picker sheet in the app.
 */

import React, { useState } from "react";
import { Alert } from "react-native";

import { useAuth } from "../../auth/context/AuthContext";
import { endSessionEarly, postRaiseConcern } from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import {
  formatEarlyEndReasonDisplay,
  type EarlyEndReasonPayload,
  type EarlyEndRole,
} from "../earlyEndReasons";
import { EarlyEndReasonModal } from "./EarlyEndReasonModal";

type Props = {
  visible: boolean;
  lessonId: string;
  role: EarlyEndRole;
  peerName: string;
  /** Reason the partner gave when they ended the lesson, if any. */
  reason: { code: string; text: string | null } | null;
  onContinue: () => void;
};

export function SessionEndedNoticeSheet({
  visible,
  lessonId,
  role,
  peerName,
  reason,
  onContinue,
}: Props) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  const partner = peerName || (role === "trainer" ? "Your Enthusiast" : "Your Expert");
  const theirReason = formatEarlyEndReasonDisplay({
    code: reason?.code,
    text: reason?.text,
  });

  const shareMyReason = (payload: EarlyEndReasonPayload) => {
    void (async () => {
      setBusy(true);
      try {
        await endSessionEarly(lessonId, payload);
        onContinue();
      } catch (err) {
        Alert.alert(
          "Couldn't save your reason",
          getApiErrorMessage(err, "Please try again from your session history.")
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  const reportSession = (payload: EarlyEndReasonPayload) => {
    void (async () => {
      setReportBusy(true);
      try {
        await postRaiseConcern({
          name: (user?.fullname as string) ?? "",
          email: (user?.email as string) ?? "",
          reason: "Session report",
          subject: `Session reported by ${role === "trainer" ? "expert" : "enthusiast"}`,
          description:
            formatEarlyEndReasonDisplay({
              code: payload.reasonCode,
              text: payload.reasonText,
            }) ?? "Reported from the live lesson after the session ended.",
          booking_id: lessonId,
        });
        setReportDone(true);
      } catch (err) {
        Alert.alert(
          "Couldn't send your report",
          getApiErrorMessage(err, "Please try again from Contact us.")
        );
      } finally {
        setReportBusy(false);
      }
    })();
  };

  return (
    <EarlyEndReasonModal
      visible={visible}
      role={role}
      title={`${partner} ended the session`}
      subtitle={
        theirReason
          ? `Reason given: ${theirReason}. What happened from your side?`
          : "They ended the lesson without giving a reason. What happened from your side?"
      }
      confirmLabel="Share my reason"
      cancelLabel="Skip"
      busy={busy}
      onCancel={onContinue}
      onConfirm={shareMyReason}
      onReport={reportSession}
      reportBusy={reportBusy}
      reportDone={reportDone}
    />
  );
}
