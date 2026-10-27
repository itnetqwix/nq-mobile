import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, IconTile, StaggerIn } from "../../../components/ui";
import { navigateToWalletSecurity } from "../../../navigation/navigationRef";
import { radii, space, useThemeColors } from "../../../theme";

type Props = {
  onSetupPin?: () => void;
};

/** Shown when a wallet payment needs step-up auth but the trainee has no PIN yet. */
export function WalletPinSetupBanner({ onSetupPin }: Props) {
  const c = useThemeColors();
  return (
    <StaggerIn index={1}>
      <View style={[styles.box, { backgroundColor: c.warningSubtle, borderColor: c.warning }]}>
        <View style={styles.head}>
          <IconTile name="lock-closed-outline" size="md" tone="orange" />
          <View style={styles.text}>
            <AppText variant="subtitle" style={{ color: c.textHeading }}>
              Wallet PIN required
            </AppText>
            <AppText variant="bodySm" tone="muted">
              Payments this size need a 6-digit wallet PIN. Create one first, then return to
              complete payment.
            </AppText>
          </View>
        </View>
        <Button
          size="sm"
          label="Set up PIN"
          leftIcon="shield-checkmark-outline"
          onPress={() => {
            if (onSetupPin) onSetupPin();
            else navigateToWalletSecurity();
          }}
        />
      </View>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  box: {
    padding: space.md,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.smd,
    marginBottom: space.md,
  },
  head: { flexDirection: "row", gap: space.smd, alignItems: "flex-start" },
  text: { flex: 1, minWidth: 0, gap: 2 },
});
