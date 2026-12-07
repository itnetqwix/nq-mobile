/**
 * Inline Accept / Decline for trainer instant pending sessions.
 */

import { showResult } from "../../../lib/ui/resultPopup";
import { confirmReject } from "../../../lib/ui/confirmReject";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import React, { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Button } from "../../../components/ui";
import { space } from "../../../theme";
import { isInstantLesson, isPendingBooking } from "../../../lib/sessions/sessionUtils";
import { useInstantLesson } from "../InstantLessonContext";
import { instantAcceptErrorMessage } from "../instantAcceptMessages";

type Props = {
  session: Record<string, unknown>;
  layout?: "row" | "column";
  size?: "sm" | "md";
  onActionComplete?: () => void;
};

export function InstantLessonSessionActions({
  session,
  layout = "row",
  size = "sm",
  onActionComplete,
}: Props) {
  const { acceptInstantSession, declineInstantSession } = useInstantLesson();
  const { t } = useAppTranslation();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);

  const pending = isPendingBooking(session);
  const instant = isInstantLesson(session);
  if (!pending || !instant) return null;

  const handleAccept = async () => {
    setBusy("accept");
    try {
      await acceptInstantSession(session);
      onActionComplete?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "accept_failed";
      Alert.alert("Accept failed", instantAcceptErrorMessage(msg));
    } finally {
      setBusy(null);
    }
  };

  const handleDecline = () =>
    confirmReject({
      title: t("decisions.declineLessonTitle"),
      confirmLabel: t("chats.decline"),
      cancelLabel: t("common.cancel"),
      onConfirm: () => void declineLesson(),
    });

  const declineLesson = async () => {
    setBusy("decline");
    try {
      await declineInstantSession(session);
      showResult("declined", t("decisions.lessonDeclined"));
      onActionComplete?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "decline_failed";
      if (msg !== "missing_session_ids" && msg !== "not_connected") {
        Alert.alert("Decline failed", "Could not decline this lesson. Please try again.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.root, layout === "column" && styles.column]}>
      <View style={styles.btnWrap}>
        <Button
          label={busy === "accept" ? "Accepting…" : "Accept"}
          leftIcon="checkmark-circle-outline"
          size={size}
          fullWidth
          onPress={handleAccept}
          disabled={!!busy}
          loading={busy === "accept"}
        />
      </View>
      <View style={styles.btnWrap}>
        <Button
          label="Decline"
          variant="danger"
          leftIcon="close-circle-outline"
          size={size}
          fullWidth
          onPress={handleDecline}
          disabled={!!busy}
          loading={busy === "decline"}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    gap: space.sm,
  },
  column: {
    flexDirection: "column",
  },
  btnWrap: { flex: 1 },
});
