import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Card, ScreenContainer, SectionHeader } from "../../../components/ui";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchStorageInfo, type StoragePlanInfo } from "../../home/api/homeApi";
import { queryKeys } from "../../../lib/queryKeys";
import {
  currentPlanRecordingCopy,
  formatPlanSubtitle,
  planBullets,
  planChangeCta,
  RECOMMENDED_STORAGE_PLAN_ID,
  storageUsageWarning,
  type PlanDisplayRole,
} from "../../../lib/locker/planDisplay";
import { formatStorageGb } from "../../../lib/storageLimits";
import { StackSwipeBackShell } from "../../../navigation/StackSwipeBackShell";
import { AccountType } from "../../../constants/accountType";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useStorageCheckoutFlow, type StorageCheckoutInterval } from "../hooks/useStorageCheckoutFlow";
import { Icon } from "@/components/ui";
import { openShellSurface } from "../../../navigation/openShellSurface";

type PlanRow = StoragePlanInfo["plans"][number];

function formatPeriod(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function StoragePlanScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const { busy, busyPlanId, subscribe } = useStorageCheckoutFlow();
  const [interval, setInterval] = useState<StorageCheckoutInterval>("monthly");
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
  });

  const info = q.data;
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 2 * 1024 * 1024 * 1024;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const walletEnabled = (info?.paymentMethods ?? ["card"]).includes("wallet");
  const periodLabel = formatPeriod(info?.periodEnd);
  const intervalLabel =
    info?.billingInterval === "yearly"
      ? "Yearly"
      : info?.billingInterval === "monthly"
        ? "Monthly"
        : info?.billingInterval === "one_time"
          ? "Prepaid"
          : null;
  const periodCopy = periodLabel
    ? info?.billingStatus === "past_due"
      ? `Payment failed — update your card. Access continues until ${periodLabel}`
      : info?.renews
        ? `Auto-renews ${intervalLabel ? `(${intervalLabel}) ` : ""}on ${periodLabel}`
        : info?.willRevertToFree
          ? `Expires on ${periodLabel} — reverts to Free`
          : `Current period ends ${periodLabel}`
    : info?.billingStatus === "past_due"
      ? "Payment failed — update your card to keep your Locker plan"
      : null;

  const displayRole: PlanDisplayRole =
    info?.role === "trainer" || isTrainer ? "trainer" : "trainee";

  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      barTrack: {
        height: 10,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        overflow: "hidden",
        marginTop: space.sm,
      },
      barFill: { height: "100%", backgroundColor: palette.brandNavy },
      segment: {
        flexDirection: "row",
        padding: 4,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        marginBottom: space.md,
      },
      segBtn: { flex: 1, paddingVertical: 8, borderRadius: radii.sm, alignItems: "center" },
      segOn: { backgroundColor: palette.surfaceElevated },
      planCard: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        padding: space.md,
        marginBottom: space.sm,
        gap: 4,
      },
      planCardCurrent: { borderColor: palette.brandNavy, backgroundColor: palette.brandSubtle },
      planRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      actions: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
      compareTable: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        overflow: "hidden",
        marginBottom: space.md,
      },
      compareHead: {
        flexDirection: "row",
        backgroundColor: palette.surfaceMuted,
        paddingVertical: 8,
        paddingHorizontal: space.sm,
      },
      compareRow: {
        flexDirection: "row",
        paddingVertical: 8,
        paddingHorizontal: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      compareCell: { flex: 1, fontSize: 11 },
      modalBackdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.45)",
        justifyContent: "flex-end",
      },
      modalSheet: {
        backgroundColor: palette.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        padding: space.lg,
        maxHeight: "80%",
      },
    })
  );

  const paidPlans = useMemo(
    () => (info?.plans ?? []).filter((p) => p.id !== "free"),
    [info?.plans]
  );

  const allPlans = info?.plans ?? [];
  const detailsPlan = paidPlans.find((p) => p.id === detailsPlanId);
  const detailsCopy = detailsPlan
    ? planBullets(detailsPlan, displayRole)
    : null;

  const onSelectPlan = async (planId: string, paymentMethod: "card" | "wallet") => {
    if (planId === "free" || planId === info?.planId) return;
    setDetailsPlanId(null);
    setPendingPlanId(planId);
    const result = await subscribe(planId, interval, paymentMethod).finally(() => {
      setPendingPlanId(null);
    });
    if (result.ok) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      const end =
        "periodEnd" in result && result.periodEnd
          ? formatPeriod(result.periodEnd)
          : periodLabel;
      Alert.alert(
        t("storage.upgradedTitle"),
        end
          ? `${t("storage.upgradedBody")} Through ${end}.`
          : t("storage.upgradedBody")
      );
      return;
    }
    if ("canceled" in result && result.canceled) return;
    Alert.alert(t("storage.checkoutError"), result.message ?? t("storage.checkoutError"));
  };

  const planPrice = (plan: PlanRow) =>
    interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;

  return (
    <StackSwipeBackShell>
      <ScreenContainer scroll padding="md">
        <SectionHeader label={t("storage.title")} />
        {q.isLoading ? (
          <ActivityIndicator color={c.brandNavy} />
        ) : (
          <Card variant="outlined" padding="md" style={{ marginBottom: space.md }}>
            <Text
              style={[
                typography.label,
                {
                  color: c.brandTextOn,
                  backgroundColor: c.brandNavy,
                  alignSelf: "flex-start",
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                  borderRadius: 999,
                  overflow: "hidden",
                  marginBottom: 8,
                  fontWeight: "700",
                },
              ]}
            >
              {(info?.planLabel ?? "Free").toUpperCase()}
            </Text>
            <Text style={[typography.bodySm, { color: c.textMuted }]}>{t("storage.usage")}</Text>
            <Text style={[typography.titleMd, { color: c.text, marginTop: 4 }]}>
              {formatStorageGb(used)} / {formatStorageGb(quota)}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${pct}%` }]} />
            </View>
            {storageUsageWarning(pct) || info?.fairUse?.message ? (
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      pct >= 95 || info?.fairUse?.level === "critical"
                        ? c.danger
                        : c.warning,
                    marginTop: 6,
                    fontWeight: "600",
                  },
                ]}
              >
                {info?.fairUse?.message || storageUsageWarning(pct)}
              </Text>
            ) : null}
            <Text style={[typography.caption, { color: c.textMuted, marginTop: 6 }]}>
              {t("storage.currentPlan", { plan: info?.planLabel ?? "Free" })}
              {info?.billingInterval ? ` · ${info.billingInterval}` : ""}
            </Text>
            {isTrainer ? (
              <Text style={[typography.caption, { color: c.textMuted, marginTop: 4 }]}>
                Trainer benefits:{" "}
                {info?.entitlements?.featuredByNetqwix ? "Featured listing" : "Standard listing"}
                {" · "}
                {String(info?.entitlements?.analyticsLevel || "basic")} analytics
                {" · "}
                {String(info?.entitlements?.toolsPack || "basic")} tools pack
              </Text>
            ) : null}
            {periodCopy ? (
              <Text
                style={[
                  typography.caption,
                  {
                    color: info?.billingStatus === "past_due" ? c.danger : c.text,
                    marginTop: 4,
                    fontWeight: "600",
                  },
                ]}
              >
                {periodCopy}
              </Text>
            ) : null}
            {info?.billingStatus === "past_due" ? (
              <Button
                title={t("storage.updateCardCta", {
                  defaultValue: "Update payment method",
                })}
                variant="secondary"
                size="sm"
                style={{ marginTop: space.sm }}
                onPress={() =>
                  openShellSurface(navigation as any, { surfaceId: "wallet" })
                }
              />
            ) : null}
            <Text style={[typography.caption, { color: c.textMuted, marginTop: 6 }]}>
              {currentPlanRecordingCopy({
                recordingEnabled: info?.recordingEnabled,
                recordingQualityLabel: info?.recordingQualityLabel,
                isTrainer,
              })}
            </Text>
          </Card>
        )}

        {allPlans.length > 0 ? (
          <View style={styles.compareTable}>
            <View style={styles.compareHead}>
              {["Plan", "Storage", "Recording", "Price"].map((h) => (
                <Text key={h} style={[styles.compareCell, { fontWeight: "700", color: c.textMuted }]}>
                  {h}
                </Text>
              ))}
            </View>
            {allPlans.map((p) => {
              const price =
                interval === "yearly"
                  ? p.yearlyPrice <= 0
                    ? "Free"
                    : `$${p.yearlyPrice.toFixed(2)}/yr`
                  : p.monthlyPrice <= 0
                    ? "Free"
                    : `$${p.monthlyPrice.toFixed(2)}/mo`;
              const rec =
                p.recordingEnabled && p.recordingQualityLabel
                  ? p.recordingQualityLabel
                  : p.recordingEnabled
                    ? "Yes"
                    : "—";
              const isCurrent = info?.planId === p.id;
              return (
                <View
                  key={p.id}
                  style={[
                    styles.compareRow,
                    isCurrent ? { backgroundColor: c.brandSubtle } : undefined,
                  ]}
                >
                  <Text style={[styles.compareCell, { color: c.text, fontWeight: isCurrent ? "700" : "400" }]}>
                    {p.label}
                  </Text>
                  <Text style={[styles.compareCell, { color: c.textMuted }]}>
                    {formatStorageGb(p.quotaBytes)}
                  </Text>
                  <Text style={[styles.compareCell, { color: c.textMuted }]}>{rec}</Text>
                  <Text style={[styles.compareCell, { color: c.textMuted }]}>{price}</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.segment}>
          {(["monthly", "yearly"] as const).map((iv) => (
            <Pressable
              key={iv}
              style={[styles.segBtn, interval === iv && styles.segOn]}
              onPress={() => setInterval(iv)}
            >
              <Text
                style={[
                  typography.label,
                  { color: interval === iv ? c.brandNavy : c.textMuted, fontWeight: "700" },
                ]}
              >
                {t(`storage.interval.${iv}`)}
              </Text>
            </Pressable>
          ))}
        </View>

        {interval === "yearly" ? (
          <Text style={[typography.caption, { color: c.success, marginBottom: space.sm }]}>
            {t("storage.yearlySavings")}
          </Text>
        ) : null}

        {paidPlans.map((plan) => {
          const price = planPrice(plan);
          const isCurrent = info?.planId === plan.id;
          const cta = planChangeCta(info?.planId, plan.id);
          return (
            <View
              key={plan.id}
              style={[styles.planCard, isCurrent && styles.planCardCurrent]}
            >
              <View style={styles.planRow}>
                <View style={{ flex: 1, paddingRight: space.sm }}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <Text style={[typography.titleSm, { color: c.text }]}>{plan.label}</Text>
                    {plan.id === RECOMMENDED_STORAGE_PLAN_ID ? (
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: c.brandNavy,
                            fontWeight: "700",
                            textTransform: "uppercase",
                            fontSize: 10,
                          },
                        ]}
                      >
                        Recommended
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[typography.caption, { color: c.textMuted }]}>
                    {formatPlanSubtitle(plan)}
                  </Text>
                </View>
                <Text style={[typography.titleSm, { color: c.brandNavy }]}>
                  ${price.toFixed(2)}
                  {interval === "monthly" ? t("storage.perMonth") : t("storage.perYear")}
                </Text>
              </View>
              <View style={styles.actions}>
                <Button
                  label="Details"
                  onPress={() => setDetailsPlanId(plan.id)}
                  size="sm"
                  variant="secondary"
                  style={{ flex: 1 }}
                />
                {!isCurrent && plan.id !== "free" ? (
                  <>
                    <Button
                      label={busyPlanId === plan.id ? t("common.loading") : cta}
                      onPress={() => void onSelectPlan(plan.id, "card")}
                      disabled={busyPlanId === plan.id}
                      size="sm"
                      style={{ flex: 1 }}
                    />
                    {walletEnabled ? (
                      <Button
                        label={busyPlanId === plan.id ? t("common.loading") : "Wallet"}
                        onPress={() => void onSelectPlan(plan.id, "wallet")}
                        disabled={busyPlanId === plan.id}
                        size="sm"
                        variant="secondary"
                        style={{ flex: 1 }}
                      />
                    ) : null}
                  </>
                ) : isCurrent ? (
                  <Text style={[typography.caption, { color: c.textMuted, alignSelf: "center" }]}>
                    {t("storage.currentBadge")}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}

        <Pressable
          onPress={() => navigation.goBack()}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: space.lg }}
        >
          <Icon name="chevron-back" size={18} color={c.brandNavy} />
          <Text style={{ color: c.brandNavy, fontWeight: "600" }}>{t("common.back")}</Text>
        </Pressable>
      </ScreenContainer>

      <Modal
        visible={!!detailsPlan && !!detailsCopy}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailsPlanId(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDetailsPlanId(null)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            {detailsPlan && detailsCopy ? (
              <ScrollView>
                <Text style={[typography.caption, { color: c.textMuted, fontWeight: "700" }]}>
                  PLAN DETAILS
                </Text>
                <Text style={[typography.titleMd, { color: c.brandNavy, marginTop: 4 }]}>
                  {detailsPlan.label}
                </Text>
                <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 4 }]}>
                  {detailsCopy.description}
                </Text>
                <Text style={[typography.caption, { color: c.textMuted, marginTop: 12 }]}>
                  {formatPlanSubtitle(detailsPlan)} · $
                  {planPrice(detailsPlan).toFixed(2)}
                  {interval === "monthly" ? "/mo" : "/yr"}
                </Text>
                {detailsCopy.features.map((f) => (
                  <View
                    key={f}
                    style={{ flexDirection: "row", gap: 8, marginTop: 10, alignItems: "flex-start" }}
                  >
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: c.brandNavy,
                        marginTop: 6,
                      }}
                    />
                    <Text style={[typography.bodySm, { color: c.text, flex: 1 }]}>{f}</Text>
                  </View>
                ))}
                {info?.planId !== detailsPlan.id ? (
                  <Button
                    label={planChangeCta(info?.planId, detailsPlan.id)}
                    onPress={() => void onSelectPlan(detailsPlan.id, "card")}
                    disabled={busyPlanId === detailsPlan.id}
                    style={{ marginTop: space.lg }}
                  />
                ) : (
                  <Text
                    style={[
                      typography.caption,
                      { color: c.textMuted, textAlign: "center", marginTop: space.lg },
                    ]}
                  >
                    {t("storage.currentBadge")}
                  </Text>
                )}
                <Button
                  label={t("common.close")}
                  variant="secondary"
                  onPress={() => setDetailsPlanId(null)}
                  style={{ marginTop: space.sm, marginBottom: space.md }}
                />
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </StackSwipeBackShell>
  );
}
