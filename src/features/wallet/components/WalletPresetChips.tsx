import React from "react";
import { StyleSheet, View } from "react-native";
import { Chip } from "../../../components/ui";
import { useCurrencyFormatter } from "../../../lib/intl";
import { space } from "../../../theme";

type Props = {
  presets: number[];
  /** Current amount as typed (string), compared to each preset. */
  value: string;
  onChange: (next: string) => void;
  currency?: string;
};

/** Quick-pick amount chips; the chip matching the typed value is selected. */
export function WalletPresetChips({ presets, value, onChange, currency }: Props) {
  const fmt = useCurrencyFormatter();
  return (
    <View style={styles.row}>
      {presets.map((p) => (
        <Chip
          key={p}
          label={fmt(p, { currency, maximumFractionDigits: 0 })}
          accessibilityRole="radio"
          selected={value === String(p)}
          onPress={() => onChange(String(p))}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
