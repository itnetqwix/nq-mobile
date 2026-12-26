import React, { useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AccountType } from "../../../constants/accountType";
import { AuthEscapeLink } from "../../auth/components/AuthEscapeLink";
import { PendingDeletionNotice } from "../../account-lifecycle/components/PendingDeletionNotice";
import { useAuth } from "../../auth/context/AuthContext";
import { reapplyAccount } from "../../clips/api/clipsApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";

type Props = {
  onReapplied: () => void;
};

export function AccountRejectedScreen({ onReapplied }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const { user, accountType, refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reason = useMemo(() => {
    if (accountType === AccountType.TRAINER) {
      const tv = (user?.trainer_verification || {}) as Record<string, unknown>;
      return String(tv.rejection_reason || "").trim();
    }
    return String((user as any)?.account_rejection_reason || "").trim();
  }, [user, accountType]);

  const reapply = async () => {
    setBusy(true);
    setError(null);
    try {
      await reapplyAccount();
      await refreshUser();
      onReapplied();
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        <AuthEscapeLink variant="signout" />
        <PendingDeletionNotice />
        <Text style={styles.title}>{t("verification.accountRejectedTitle")}</Text>
        <Text style={styles.lead}>{t("verification.accountRejectedLead")}</Text>
        {reason ? (
          <View style={styles.reasonBox}>
            <Text style={styles.reasonLabel}>{t("verification.rejectionReasonLabel")}</Text>
            <Text style={styles.reasonText}>{reason}</Text>
          </View>
        ) : (
          <Text style={styles.muted}>{t("verification.noRejectionReason")}</Text>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          style={[styles.btn, busy && styles.btnDisabled]}
          onPress={() => void reapply()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={c.brandTextOn} />
          ) : (
            <Text style={styles.btnText}>{t("verification.reapplyCta")}</Text>
          )}
        </Pressable>
        <Pressable
          style={styles.support}
          accessibilityRole="button"
          onPress={() =>
            void Linking.openURL("mailto:support@netqwix.com?subject=Account not approved").catch(() =>
              setError("support@netqwix.com")
            )
          }
        >
          <Text style={styles.supportText}>{t("verification.contactSupport")}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      safe: { flex: 1, backgroundColor: c.background },
      body: { padding: space.lg, paddingTop: space.xl },
      title: { ...typography.titleLg, color: c.text, marginBottom: space.sm },
      lead: { ...typography.bodyMd, color: c.textMuted, marginBottom: space.lg, lineHeight: 22 },
      reasonBox: {
        backgroundColor: c.surfaceMuted,
        borderRadius: radii.lg,
        padding: space.md,
        marginBottom: space.lg,
        borderWidth: 1,
        borderColor: c.border,
      },
      reasonLabel: { ...typography.caption, color: c.textMuted, marginBottom: 6 },
      reasonText: { ...typography.bodyMd, color: c.text, lineHeight: 22 },
      muted: { color: c.textMuted, marginBottom: space.lg },
      error: { color: c.danger, marginBottom: space.md },
      btn: {
        backgroundColor: c.brandNavy,
        borderRadius: radii.md,
        paddingVertical: 14,
        alignItems: "center",
      },
      btnDisabled: { opacity: 0.6 },
      support: { alignItems: "center", paddingVertical: space.md },
      supportText: { color: c.brandAccent, ...typography.bodyMdStrong },
      btnText: { color: c.brandTextOn, ...typography.bodyLgStrong },
    })
  );
}
