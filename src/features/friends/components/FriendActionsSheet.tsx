import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, Icon, PressableScale, Sheet, type IconName } from "../../../components/ui";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";

export type FriendActionTarget = { userId: string; name: string };

type Step = "menu" | "report" | "remove" | "block";

type Props = {
  target: FriendActionTarget | null;
  reportReasons: string[];
  onClose: () => void;
  onRemove: (target: FriendActionTarget) => void;
  onBlock: (target: FriendActionTarget) => void;
  onReport: (target: FriendActionTarget, reason: string) => void;
};

/** One sheet for the friend overflow menu: actions → confirm / report reason, no stacked alerts. */
export function FriendActionsSheet({ target, reportReasons, onClose, onRemove, onBlock, onReport }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [step, setStep] = useState<Step>("menu");

  useEffect(() => {
    if (target) setStep("menu");
  }, [target]);

  const name = target?.name ?? "";
  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  const Row = ({
    icon,
    label,
    danger,
    onPress,
  }: {
    icon: IconName;
    label: string;
    danger?: boolean;
    onPress: () => void;
  }) => (
    <PressableScale
      haptic="select"
      onPress={onPress}
      style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
      accessibilityRole="button"
    >
      <Icon name={icon} size={20} color={danger ? c.danger : c.text} />
      <Text style={[styles.rowLabel, { color: danger ? c.danger : c.text }]}>{label}</Text>
      <Icon name="chevron-forward" size={16} color={c.textMuted} />
    </PressableScale>
  );

  const title =
    step === "report"
      ? t("friends.reportTitle", { name })
      : step === "remove"
        ? t("friends.removeConfirmTitle")
        : step === "block"
          ? t("friends.blockConfirmTitle")
          : name;
  const description =
    step === "report"
      ? t("friends.pickReason")
      : step === "remove"
        ? t("friends.removeConfirmBody", { name })
        : step === "block"
          ? t("friends.blockConfirmBody", { name })
          : t("friends.chooseAction");

  return (
    <Sheet visible={!!target} onClose={onClose} title={title} description={description}>
      <View style={styles.list}>
        {step === "menu" ? (
          <>
            <Row icon="person-remove-outline" label={t("friends.removeFriend")} onPress={() => setStep("remove")} />
            <Row icon="ban-outline" label={t("friends.blockUser")} danger onPress={() => setStep("block")} />
            <Row icon="flag-outline" label={t("friends.reportUser")} onPress={() => setStep("report")} />
          </>
        ) : step === "report" ? (
          reportReasons.map((reason) => (
            <Row key={reason} icon="flag-outline" label={reason} onPress={() => run(() => target && onReport(target, reason))} />
          ))
        ) : (
          <>
            <Button
              label={step === "remove" ? t("friends.remove") : t("friends.block")}
              variant="danger"
              haptic="warning"
              onPress={() => run(() => target && (step === "remove" ? onRemove(target) : onBlock(target)))}
            />
            <Button label={t("common.cancel")} variant="ghost" onPress={() => setStep("menu")} />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xs, paddingTop: space.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 50,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  rowLabel: { ...typography.bodyMd, flex: 1, fontWeight: "600" },
});
