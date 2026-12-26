import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Button } from "../../../components/ui";
import { space, typography, useThemeColors } from "../../../theme";
import type { HomeStackParamList } from "../../../navigation/types";
import { openShellSurface } from "../../../navigation/openShellSurface";
import { ProfileCompletionPill } from "../../onboarding/components/ProfileCompletionPill";
import { notifyAdminResubmit } from "../verificationApi";
import { useTrainerSoftGate } from "./TrainerSoftGateContext";
import { isAwaitingSubmission } from "./expertApplicationCopy";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { useAuth } from "../../auth/context/AuthContext";
import { reapplyAccount } from "../../clips/api/clipsApi";

export function TrainerReviewHubCard() {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const { refreshUser } = useAuth();
  const { softGate, reviewStatus, feedbackMessage, rejectionReason, refetch, status } =
    useTrainerSoftGate();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!softGate && reviewStatus !== "confirmed") return null;
  // Nothing has been sent in yet: the "Start verification" notice covers this.
  if (isAwaitingSubmission(status)) return null;

  if (reviewStatus === "confirmed" || (!softGate && status?.status === "approved")) {
    // KYC process removed — no "set up payouts" wall after confirm.
    return null;
  }

  const chip =
    reviewStatus === "feedback"
      ? { label: "Feedback", color: c.warning }
      : reviewStatus === "rejected"
        ? { label: "Rejected", color: c.danger }
        : { label: "Under review", color: c.primary };

  const onNotify = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await notifyAdminResubmit();
      setMsg("Admin notified: we’ll re-review your profile.");
      refetch();
    } catch (e: any) {
      setMsg(e?.message || "Could not notify admin");
    } finally {
      setBusy(false);
    }
  };

  const onSubmitAgain = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await reapplyAccount();
      await refreshUser();
    } catch (e) {
      setMsg(getApiErrorMessage(e));
    } finally {
      // Also after a refusal: the application may no longer be rejected.
      refetch();
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.row}>
        <View style={[styles.chip, { backgroundColor: chip.color + "22" }]}>
          <Text style={[typography.caption, { color: chip.color, fontWeight: "700" }]}>{chip.label}</Text>
        </View>
        <Icon name="shield-checkmark-outline" size={18} color={c.textSecondary} />
      </View>

      {reviewStatus === "rejected" ? (
        <>
          <Text style={[typography.titleMd, { color: c.text, marginTop: space.sm }]}>
            Profile not approved
          </Text>
          {rejectionReason ? (
            <Text style={[typography.body, { color: c.textSecondary, marginTop: space.xs }]}>
              {rejectionReason}
            </Text>
          ) : null}
          <Text style={[typography.body, { color: c.textSecondary, marginTop: space.sm }]}>
            {t("softGate.rejectedCardHint")}
          </Text>
          <Button
            label={t("softGate.submitAgain")}
            onPress={() => void onSubmitAgain()}
            disabled={busy}
            style={{ marginTop: space.md }}
          />
          <Button
            label="Contact support"
            variant="secondary"
            onPress={() => openShellSurface(navigation, { surfaceId: "reportIssue" })}
            style={{ marginTop: space.md }}
          />
        </>
      ) : reviewStatus === "feedback" ? (
        <>
          <Text style={[typography.titleMd, { color: c.text, marginTop: space.sm }]}>
            Updates requested
          </Text>
          <Text style={[typography.body, { color: c.textSecondary, marginTop: space.xs }]}>
            {feedbackMessage || "Please update your NetQwix profile, then notify admin."}
          </Text>
          <Button
            label="Open Settings"
            variant="secondary"
            onPress={() => openShellSurface(navigation, { surfaceId: "settings" })}
            style={{ marginTop: space.md }}
          />
          <Button
            label={busy ? "Sending…" : "I’ve updated: notify admin"}
            onPress={() => void onNotify()}
            disabled={busy}
            style={{ marginTop: space.sm }}
          />
        </>
      ) : (
        <>
          <Text style={[typography.titleMd, { color: c.text, marginTop: space.sm }]}>
            Application under review
          </Text>
          <Text style={[typography.body, { color: c.textSecondary, marginTop: space.xs }]}>
            Thanks for submitting. Our team typically reviews Expert applications within 24–48 hours.
            Schedule and bookings unlock when you’re confirmed. If you edit anything, notify admin so
            they pull the latest version.
          </Text>
          <Button
            label="Open Settings"
            variant="secondary"
            onPress={() => openShellSurface(navigation, { surfaceId: "settings" })}
            style={{ marginTop: space.md }}
          />
          <Button
            label={busy ? "Sending…" : "I’ve updated: notify admin"}
            onPress={() => void onNotify()}
            disabled={busy}
            style={{ marginTop: space.sm }}
          />
        </>
      )}

      {msg ? (
        <Text style={[typography.caption, { color: c.textSecondary, marginTop: space.sm }]}>{msg}</Text>
      ) : null}
      {busy ? <ActivityIndicator style={{ marginTop: space.sm }} color={c.primary} /> : null}

      <View style={{ marginTop: space.md }}>
        <ProfileCompletionPill allowSnooze={false} />
      </View>

      <Pressable
        onPress={() => openShellSurface(navigation, { surfaceId: "settings" })}
        style={styles.linkRow}
        accessibilityRole="button"
      >
        <Text style={[typography.body, { color: c.primary, fontWeight: "600" }]}>Continue in Settings</Text>
        <Icon name="chevron-forward" size={16} color={c.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: space.lg,
    marginBottom: space.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: space.md,
  },
});
