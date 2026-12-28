import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Platform, StyleSheet, Switch, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Sheet } from "../../../components/ui";
import { track } from "../../../lib/analytics";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../lib/queryKeys";
import { navigateToStoragePlan } from "../../../navigation/navigationRef";
import { space, useThemeColors } from "../../../theme";
import {
  createStoragePortalSession,
  resumeStoragePlan,
  type ContinuePromptKind,
  type StorageContinuePrompt,
} from "../../home/api/homeApi";
import { useAutopayToggle } from "../hooks/useAutopayToggle";
import { usePlanContinuePrompt } from "../hooks/usePlanContinuePrompt";
import { usePlanSheet } from "../PlanSheetContext";
import { canHandOffPlanToWeb, canPurchaseLockerPlans } from "../../../config/storePolicy";
import { openPlanOnWeb, PlanHandoffError, type PlanHandoffTarget } from "../planHandoff";
import { formatPlanDate, promptUnchanged, whenText } from "../planPromptCopy";

const COPY_KEY: Record<ContinuePromptKind, string> = {
  payment_failed: "paymentFailed",
  autopay_failed: "autopayFailed",
  ending: "ending",
  renews_soon: "renewsSoon",
  ended: "ended",
};

/**
 * Account notice about the plan (not a growth prompt): payment failed, autopay failed, ending,
 * renewing soon, ended. Mounted once at the app root; `usePlanContinuePrompt` decides when.
 * Android opens the exact web page signed in (one-time link); iOS gets plain information only:
 * no price, no purchase button, no link (Apple 3.1.1).
 *
 * After the web page opens the sheet waits; on return it refetches the plan. If the prompt is
 * unchanged it says payment can take a minute and offers Refresh.
 */
export function PlanContinueSheet() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const queryClient = useQueryClient();
  const { openPlans } = usePlanSheet();
  const { visible, info, snooze, finish } = usePlanContinuePrompt();
  const autopay = useAutopayToggle(info);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState<"idle" | "waiting" | "slow">("idle");
  const baseline = useRef<Pick<StorageContinuePrompt, "kind" | "periodKey"> | null>(null);
  const shownKey = visible ? `${visible.prompt.kind}:${visible.prompt.periodKey}` : null;

  const checkAfterReturn = async () => {
    const before = baseline.current;
    if (!before) return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    const after = queryClient.getQueryData<{ continuePrompt?: StorageContinuePrompt | null }>(queryKeys.storage.info)?.continuePrompt;
    setWait(promptUnchanged(before, after) ? "slow" : "idle");
  };
  const checkRef = useRef(checkAfterReturn);
  checkRef.current = checkAfterReturn;

  // A different prompt (or none) means the plan moved on: forget the wait.
  useEffect(() => {
    setWait("idle");
    baseline.current = null;
  }, [shownKey]);

  // Coming back from the browser: refetch the plan and see whether the payment landed.
  const waiting = wait === "waiting";
  useEffect(() => {
    if (!waiting) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void checkRef.current();
    });
    return () => sub.remove();
  }, [waiting]);

  if (!visible || !info) return <>{autopay.pinModal}</>;

  const { prompt, variant } = visible;
  const plan = info.planLabel || info.lapsedPlan || "";
  const dateIso = prompt.endsAt ?? info.periodEnd ?? null;
  const date = formatPlanDate(dateIso);
  const when = whenText(prompt.timeLeftPhrase, date, t);
  const key = COPY_KEY[prompt.kind];
  const isInfo = variant === "info";
  const handoff = !isInfo && canHandOffPlanToWeb(Platform.OS);

  let title = t(`plans.continue.${key}.title`, { plan, date, when });
  let body = isInfo
    ? t(`plans.continue.info.${key}`, { plan, date, when })
    : t(`plans.continue.${key}.body`, { plan, date, when });
  if (wait !== "idle") {
    const w = wait === "waiting" ? "waiting" : "slow";
    title = t(`plans.continue.${w}.title`);
    body = t(`plans.continue.${w}.body`);
  }

  const run = async (action: string, fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
      finish(action);
    } catch (e) {
      haptics.error();
      Alert.alert("", getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });

  /** This sheet closes first: iOS drops a modal presented while another is still on screen. */
  const openPlansNext: typeof openPlans = (reason, planId) => {
    setTimeout(() => openPlans(reason, planId), 600);
  };

  /** Mint the one-time link at the tap and open it at once. Any failure: friendly retry, nothing opens. */
  const goToWeb = async (target: PlanHandoffTarget) => {
    if (busy) return;
    setBusy(true);
    try {
      baseline.current = { kind: prompt.kind, periodKey: prompt.periodKey };
      await openPlanOnWeb(target);
      track("plan_continue_clicked", { props: { kind: prompt.kind, action: `web_${target}` } });
      setWait("waiting");
    } catch (e) {
      baseline.current = null;
      haptics.error();
      Alert.alert(
        "",
        t(e instanceof PlanHandoffError && e.code === "unavailable" ? "plans.continue.handoffUnavailable" : "plans.continue.handoffError")
      );
    } finally {
      setBusy(false);
    }
  };

  const openBilling = () => {
    if (handoff) return void goToWeb("billing");
    void run("update_payment", async () => {
      if (info.actions?.canManageBilling && canPurchaseLockerPlans()) {
        const { url } = await createStoragePortalSession();
        if (url) await Linking.openURL(url);
      } else {
        navigateToStoragePlan();
      }
    });
  };

  const renew = () => {
    if (handoff) return void goToWeb("renew");
    void run("renew", () => {
      openPlansNext("endingSoon", info.planId === "free" ? null : info.planId);
    });
  };

  const resume = () =>
    run("resume", async () => {
      await resumeStoragePlan();
      await refresh();
    });

  let primary: { label: string; onPress: () => void } | null = null;
  let secondary: { label: string; onPress: () => void } | null = null;
  if (wait === "slow") {
    primary = { label: t("plans.continue.refresh"), onPress: () => void checkAfterReturn() };
  } else if (wait === "waiting") {
    primary = null;
  } else if (!isInfo) {
    switch (prompt.kind) {
      case "payment_failed":
        primary = { label: t("plans.continue.updatePayment"), onPress: openBilling };
        break;
      case "autopay_failed":
        primary = { label: t("plans.continue.renew"), onPress: renew };
        break;
      case "ending":
        primary = info.actions?.canResume
          ? { label: t("plans.continue.keepPlan"), onPress: () => void resume() }
          : { label: t("plans.continue.renew"), onPress: renew };
        break;
      case "renews_soon":
        primary = { label: t("plans.continue.gotIt"), onPress: () => finish("ack") };
        secondary = {
          label: t("plans.continue.manage"),
          onPress: () => {
            if (handoff) return void goToWeb("autopay");
            navigateToStoragePlan();
            finish("manage");
          },
        };
        break;
      case "ended":
        primary = {
          label: t("plans.continue.choosePlan"),
          onPress: () => {
            if (handoff) return void goToWeb("renew");
            openPlansNext("winBack", info.lapsedPlan && info.lapsedPlan !== "free" ? info.lapsedPlan : "plus_5gb");
            finish("choose_plan");
          },
        };
        break;
    }
  } else {
    primary = { label: t("plans.continue.gotIt"), onPress: () => finish("ack") };
  }

  // Wallet plans can opt in to auto-renew right here; card plans use "Keep my plan".
  const showSwitch =
    !isInfo &&
    wait === "idle" &&
    (prompt.kind === "ending" || prompt.kind === "autopay_failed") &&
    info.autopay?.canToggle &&
    info.autopay.method === "wallet";

  return (
    <>
      <Sheet visible onClose={snooze} title={title} description={body} showClose>
        <View style={styles.body}>
          {showSwitch ? (
            <View style={[styles.switchRow, { backgroundColor: c.surfaceMuted }]}>
              <AppText variant="bodyMdStrong" style={{ color: c.textHeading, flex: 1 }}>
                {t("plans.continue.autopayToggle")}
              </AppText>
              <Switch
                value={!!info.autopay?.enabled}
                onValueChange={autopay.toggle}
                disabled={autopay.busy}
                accessibilityLabel={t("plans.autopay.a11y")}
              />
            </View>
          ) : null}
          <View style={styles.actions}>
            {primary ? <Button label={primary.label} onPress={primary.onPress} loading={busy} disabled={busy} /> : null}
            {secondary && wait === "idle" ? <Button label={secondary.label} variant="secondary" onPress={secondary.onPress} disabled={busy} /> : null}
            {!isInfo && prompt.kind !== "renews_soon" && wait !== "waiting" ? (
              <Button label={t("plans.continue.later")} variant="ghost" onPress={snooze} disabled={busy} />
            ) : null}
          </View>
        </View>
      </Sheet>
      {autopay.pinModal}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderRadius: 16 },
  actions: { gap: space.sm },
});
