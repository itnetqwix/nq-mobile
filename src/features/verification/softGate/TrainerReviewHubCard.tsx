import { Ionicons } from "@expo/vector-icons";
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

const SUPPORT_EMAIL = "support@netqwix.com";

export function TrainerReviewHubCard() {
  const c = useThemeColors();
  const { softGate, reviewStatus, feedbackMessage, rejectionReason, payoutsReady, refetch, status } =
    useTrainerSoftGate();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!softGate && reviewStatus !== "confirmed") return null;

  if (reviewStatus === "confirmed" || (!softGate && status?.status === "approved")) {
    if (payoutsReady) return null;
    return (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[typography.titleMd, { color: c.text }]}>Withdraw to your bank</Text>
        <Text style={[typography.body, { color: c.textSecondary, marginTop: space.xs }]}>
          Lesson earnings land in your NetQwix wallet first. Connect Stripe when you’re ready to
          withdraw to your US bank — you can accept paid bookings without this.
        </Text>
        <Button
          label="Set up payouts"
          onPress={() => openShellSurface(navigation, { surfaceId: "wallet" })}
          style={{ marginTop: space.md }}
        />
        <Button
          label="Open wallet"
          variant="secondary"
          onPress={() => openShellSurface(navigation, { surfaceId: "wallet" })}
          style={{ marginTop: space.sm }}
        />
      </View>
    );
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
      setMsg("Admin notified — we’ll re-review your profile.");
      refetch();
    } catch (e: any) {
      setMsg(e?.message || "Could not notify admin");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.row}>
        <View style={[styles.chip, { backgroundColor: chip.color + "22" }]}>
          <Text style={[typography.caption, { color: chip.color, fontWeight: "700" }]}>{chip.label}</Text>
        </View>
        <Ionicons name="shield-checkmark-outline" size={18} color={c.textSecondary} />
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
            Contact us at {SUPPORT_EMAIL} if you have questions, or update your profile and reapply.
          </Text>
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
            label={busy ? "Sending…" : "I’ve updated — notify admin"}
            onPress={() => void onNotify()}
            disabled={busy}
            style={{ marginTop: space.sm }}
          />
        </>
      ) : (
        <>
          <Text style={[typography.titleMd, { color: c.text, marginTop: space.sm }]}>
            Profile under review
          </Text>
          <Text style={[typography.body, { color: c.textSecondary, marginTop: space.xs }]}>
            We’re reviewing your profile. You’ll usually hear back within 24–48 hours. Meanwhile, finish
            your profile below — Schedule and bookings unlock when you’re confirmed.
          </Text>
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
        <Ionicons name="chevron-forward" size={16} color={c.primary} />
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
