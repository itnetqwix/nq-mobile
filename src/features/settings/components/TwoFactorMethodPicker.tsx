import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Icon, PressableScale } from "../../../components/ui";
import { radii, space, useThemeColors } from "../../../theme";

export type TwoFactorMethod = "email" | "sms";

type Props = {
  value: TwoFactorMethod;
  onChange: (m: TwoFactorMethod) => void;
};

/** Two large selectable tiles for how verification codes are delivered. */
export function TwoFactorMethodPicker({ value, onChange }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const options = [
    {
      key: "email" as const,
      icon: "mail-outline" as const,
      label: t("twoFactor.email", { defaultValue: "Email" }),
      a11y: t("twoFactor.methodEmailA11y", { defaultValue: "Receive codes by email" }),
    },
    {
      key: "sms" as const,
      icon: "chatbubble-outline" as const,
      label: t("twoFactor.sms", { defaultValue: "SMS" }),
      a11y: t("twoFactor.methodSmsA11y", { defaultValue: "Receive codes by SMS" }),
    },
  ];

  return (
    <View style={styles.row}>
      {options.map((o) => {
        const active = value === o.key;
        return (
          <PressableScale
            key={o.key}
            haptic="select"
            pressedScale={0.97}
            accessibilityRole="button"
            accessibilityLabel={o.a11y}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.key)}
            style={[
              styles.tile,
              {
                backgroundColor: active ? c.brandAccentSubtle : c.surfaceElevated,
                borderColor: active ? c.brandAccent : c.border,
                borderWidth: active ? 1.5 : 1,
              },
            ]}
          >
            <Icon name={o.icon} size={22} color={active ? c.brandAccent : c.textMuted} />
            <AppText
              variant="labelStrong"
              style={{ color: active ? c.brandAccent : c.textSecondary }}
            >
              {o.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.smd },
  tile: {
    flex: 1,
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.md,
    borderRadius: radii.lg,
  },
});
