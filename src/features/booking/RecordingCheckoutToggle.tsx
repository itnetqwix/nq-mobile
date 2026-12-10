import { StyleSheet, Text } from "react-native";

import { useThemeColors } from "../../theme/ThemeContext";

/** Checkout hint — Record is in-call only, plan-gated, never armed at booking. */
export function RecordingCheckoutToggle() {
  const colors = useThemeColors();
  return (
    <Text style={[styles.body, { color: colors.textSecondary }]}>
      In-lesson recording depends on your current plan.
    </Text>
  );
}

const styles = StyleSheet.create({
  body: { marginBottom: 12, fontSize: 11, lineHeight: 16 },
});
