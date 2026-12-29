import { useQuery } from "@tanstack/react-query";
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button } from "../../../components/ui";
import { canHandOffPlanToWeb } from "../../../config/storePolicy";
import { queryKeys } from "../../../lib/queryKeys";
import { space, typography, useThemeColors } from "../../../theme";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { planWaitId } from "../../settings/lib/managePlanActions";
import { waitCopyKeys, type WaitPromptId } from "../handoffFlow";
import { usePlanWebHandoff } from "../hooks/usePlanWebHandoff";

/** Until the plan is loaded there is nothing to compare with on return, so the wait simply ends. */
const UNKNOWN_PLAN: WaitPromptId = { kind: "renews_soon", periodKey: "", autopay: false };

type Props = {
  /** `renew`: the plan ended. `plans`: choose a plan. */
  target: "renew" | "plans";
};

/**
 * One button that opens the signed-in web plan page, with the same waiting, slow and cancel states
 * as the Settings plan card. Android only: renders nothing on iOS (Apple 3.1.1).
 */
export function PlanWebAction({ target }: Props) {
  return canHandOffPlanToWeb(Platform.OS) ? <WebAction target={target} /> : null;
}

function WebAction({ target }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const info = useQuery({ queryKey: queryKeys.storage.info, queryFn: fetchStorageInfo, staleTime: 60_000 }).data;
  const id = info ? planWaitId(info) : UNKNOWN_PLAN;
  const web = usePlanWebHandoff((i) => (i ? planWaitId(i) : null), info ? id.periodKey : null);
  const { waitState } = web;

  // Looking at plans changes nothing by itself, so only a renewal can be "slow".
  const open = () => void web.goToWeb(target, id, { expectsChange: target === "renew" && !!info });

  if (waitState.phase === "idle") {
    return (
      <View style={styles.row}>
        <Button
          size="sm"
          variant="secondary"
          fullWidth={false}
          label={t(target === "renew" ? "plans.continue.renew" : "plans.continue.choosePlan")}
          loading={web.busy}
          disabled={web.busy}
          onPress={open}
        />
      </View>
    );
  }

  // Payment wording only when the page opened to take a payment.
  const copy = waitCopyKeys(waitState.phase, target === "renew" ? "renew" : "autopay");
  return (
    <View style={styles.wait}>
      <View accessibilityLiveRegion="polite">
        <Text style={[typography.bodyMdStrong, { color: c.textHeading }]}>{t(copy.title)}</Text>
        <Text style={[typography.caption, { color: c.textMuted }]}>{t(copy.body)}</Text>
      </View>
      <View style={styles.row}>
        <Button
          size="sm"
          fullWidth={false}
          label={t("plans.continue.refresh")}
          disabled={web.busy}
          onPress={() => void web.checkAfterReturn()}
        />
        {waitState.phase === "slow" ? (
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            label={t("plans.continue.openWebAgain")}
            loading={web.busy}
            disabled={web.busy}
            onPress={open}
          />
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          fullWidth={false}
          label={t("common.cancel")}
          disabled={web.busy}
          onPress={web.cancelWait}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  wait: { marginTop: space.sm },
});
