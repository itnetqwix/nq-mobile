import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, IconTile, StaggerIn } from "../../../components/ui";
import { navigateToWalletSecurity } from "../../../navigation/navigationRef";
import { radii, space, useThemeColors } from "../../../theme";

type Props = {
  onSetupPin?: () => void;
  /** False where no payment is waiting (wallet home, auto top-up settings). */
  inCheckout?: boolean;
};

/** Shown to a trainee with no wallet PIN, in checkout or as a standing reminder. */
export function WalletPinSetupBanner({ onSetupPin, inCheckout = true }: Props) {
  const c = useThemeColors();
  return (
    <StaggerIn index={1}>
      <View style={[styles.box, { backgroundColor: c.warningSubtle, borderColor: c.warning }]}>
        <View style={styles.head}>
          <IconTile name="lock-closed-outline" size="md" tone="orange" />
          <View style={styles.text}>
            <AppText variant="subtitle" style={{ color: c.textHeading }}>
              {inCheckout ? "Wallet PIN required" : "Set up your wallet PIN"}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {inCheckout
                ? "Payments this size need a 6-digit wallet PIN. Create one first, then return to complete payment."
                : "Larger wallet payments and withdrawals need a 6-digit PIN."}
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
