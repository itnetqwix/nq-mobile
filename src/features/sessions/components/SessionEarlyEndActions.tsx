import { useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Button } from "../../../components/ui";
import { endSessionEarly } from "../../home/api/homeApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { EarlyEndReasonModal } from "../../calling/components/EarlyEndReasonModal";
import type { EarlyEndReasonPayload } from "../../calling/earlyEndReasons";
import { setLastInterruptedSession } from "../../calling/callRejoinStore";
import { invalidateSessions, patchSessionInQueryCaches } from "../../../lib/queryInvalidation";
import {
  canEnterLesson,
  canPromptEarlySessionEnd,
  meetingParamsForSession,
} from "../../../lib/sessions/sessionUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { navigationRef } from "../../../navigation/navigationRef";

type Props = {
  session: any;
  isTrainer: boolean;
  layout?: "row" | "column";
  size?: "md" | "sm";
  onActionComplete?: () => void;
};

export function SessionEarlyEndActions({
  session,
  isTrainer,
  layout = "column",
  size = "md",
  onActionComplete,
}: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const sessionId = String(session?._id ?? session?.id ?? "");
  const show = canPromptEarlySessionEnd(session, isTrainer);
  const canRejoin = canEnterLesson(session);

  const submitEnd = useCallback(
    async (reason: EarlyEndReasonPayload) => {
      if (!sessionId) return;
      setBusy(true);
      try {
        const res = await endSessionEarly(sessionId, reason);
        const patch = {
          ...(res?.session ?? {}),
          status: res?.session?.status ?? "completed",
        };
        setLastInterruptedSession(null);
        setReasonOpen(false);
        setTimeout(() => {
          patchSessionInQueryCaches(queryClient, sessionId, patch);
          invalidateSessions(queryClient);
          setDismissed(true);
          onActionComplete?.();
        }, 80);
        Alert.alert(
          t("sessions.earlyEndSuccessTitle", { defaultValue: "Session ended" }),
          t(
            isTrainer
              ? "sessions.earlyEndSuccessTrainer"
              : "sessions.earlyEndSuccessTrainee",
            {
              defaultValue: isTrainer
                ? "You're available to book again for the remaining time in this slot."
                : "Thanks for confirming. Your Expert is available again for the rest of this time slot.",
            }
          )
        );
      } catch (e: unknown) {
        const msg = getApiErrorMessage(
          e,
          t("sessions.earlyEndFailed", { defaultValue: "Could not end session." })
        );
        Alert.alert(
          t("sessions.earlyEndFailedTitle", { defaultValue: "Could not end session" }),
          msg
        );
      } finally {
        setBusy(false);
      }
    },
    [sessionId, isTrainer, queryClient, onActionComplete, t]
  );

  const handleRejoin = useCallback(() => {
    if (!sessionId || !canRejoin) return;
    if (navigationRef.isReady()) {
      navigationRef.navigate("Meeting", meetingParamsForSession(session) as never);
    }
  }, [sessionId, canRejoin, session]);

  if (!sessionId) return null;
  if (!reasonOpen && (dismissed || !show)) return null;

  const isRow = layout === "row";

  return (
    <View style={[styles.wrap, isRow && styles.wrapRow]}>
      <Text style={styles.prompt}>
        {t("sessions.earlyEndPrompt", { defaultValue: "Has your session ended?" })}
      </Text>
      <View style={[styles.buttons, isRow && styles.buttonsRow]}>
        <Button
          label={
            busy
              ? t("sessions.earlyEndEnding", { defaultValue: "Ending…" })
              : t("sessions.earlyEndYes", { defaultValue: "Yes, session ended" })
          }
          variant="danger"
          leftIcon="checkmark-done-outline"
          onPress={() => setReasonOpen(true)}
          disabled={busy}
          loading={busy}
          size={size}
          fullWidth={!isRow}
        />
        <Button
          label={t("sessions.rejoinSession", { defaultValue: "Rejoin session" })}
          variant="secondary"
          leftIcon="videocam-outline"
          onPress={handleRejoin}
          disabled={!canRejoin || busy}
          size={size}
          fullWidth={!isRow}
        />
      </View>

      <EarlyEndReasonModal
        visible={reasonOpen}
        role={isTrainer ? "trainer" : "trainee"}
        title={t("sessions.earlyEndReasonTitle", {
          defaultValue: "End Session Early?",
        })}
        subtitle={t("sessions.earlyEndReasonBody", {
          defaultValue: "Please let us know why you're stopping.",
        })}
        confirmLabel={t("sessions.earlyEndConfirmEnd", {
          defaultValue: "Confirm & End Session",
        })}
        cancelLabel={t("sessions.earlyEndContinue", {
          defaultValue: "Continue Session",
        })}
        busy={busy}
        onCancel={() => setReasonOpen(false)}
        onConfirm={submitEnd}
      />
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
      },
      wrapRow: {
        flex: 1,
      },
      prompt: {
        ...typography.label,
        color: c.text,
      },
      buttons: {
        gap: space.sm,
      },
      buttonsRow: {
        flexDirection: "row",
        flexWrap: "wrap",
      },
    })
  );
}
