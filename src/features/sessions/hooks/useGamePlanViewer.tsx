import React, { useCallback, useState } from "react";
import { Alert } from "react-native";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import { fetchGamePlanPdfLink } from "../lib/gamePlanPdfLink";

/**
 * Opens a session's stitched game plan PDF in the locker viewer. Used from the chat
 * game-plan card and the post-call handoff screen so both roles get the same link
 * behaviour. Render `viewer` once in the host screen.
 */
export function useGamePlanViewer() {
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [open, setOpen] = useState<{ uri: string; title: string } | null>(null);

  const openGamePlan = useCallback(
    async (sessionId: string, title?: string) => {
      if (!sessionId || busySessionId) return;
      setBusySessionId(sessionId);
      try {
        const link = await fetchGamePlanPdfLink(sessionId);
        setOpen({ uri: link.url, title: title?.trim() || "Game Plan" });
      } catch (err) {
        Alert.alert("Game plan", err instanceof Error ? err.message : "Could not open the game plan.");
      } finally {
        setBusySessionId(null);
      }
    },
    [busySessionId]
  );

  const viewer = open ? (
    <LockerViewerModal
      visible
      mode="pdf"
      uri={open.uri}
      title={open.title}
      onClose={() => setOpen(null)}
    />
  ) : null;

  return { openGamePlan, busySessionId, viewer };
}
