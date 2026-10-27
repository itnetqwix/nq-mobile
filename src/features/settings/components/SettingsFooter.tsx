import React from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { DEVDUDES_LABEL, DEVDUDES_URL } from "../../../config/env";
import { space, typography, useThemeColors } from "../../../theme";

/** Version line and "made by" credit at the bottom of Settings. */
export function SettingsFooter() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  return (
    <>
      <Text
        style={{
          ...typography.caption,
          textAlign: "center",
          color: c.textMuted,
          paddingTop: space.md,
        }}
      >
        {t("settings.footerVersion")}
      </Text>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: space.md,
          paddingTop: space.xs,
        }}
        accessibilityRole="text"
        accessibilityLabel={t("settings.footerCreditA11y", {
          defaultValue: "Made with love by {{label}}",
          label: DEVDUDES_LABEL,
        })}
      >
        <Text style={[typography.caption, { color: c.textMuted }]}>
          {t("settings.footerCreditPrefix", { defaultValue: "Made with " })}
        </Text>
        <Text style={typography.caption}>{"❤️"}</Text>
        <Text style={[typography.caption, { color: c.textMuted }]}>
          {t("settings.footerCreditBy", { defaultValue: " by " })}
        </Text>
        <Pressable
          onPress={() => {
            void Linking.openURL(DEVDUDES_URL).catch(() => {
              /* best-effort external link */
            });
          }}
          hitSlop={6}
          accessibilityRole="link"
          accessibilityLabel={DEVDUDES_LABEL}
        >
          <Text
            style={{
              ...typography.captionStrong,
              color: c.brandNavy,
              textDecorationLine: "underline",
            }}
          >
            {DEVDUDES_LABEL}
          </Text>
        </Pressable>
      </View>
    </>
  );
}
