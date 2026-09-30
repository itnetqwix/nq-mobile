import React from "react";
import { StyleSheet, View } from "react-native";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { space } from "../../theme";

export type ConfirmSheetProps = {
  visible: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Bottom-sheet confirmation for destructive or consequential actions. */
export function ConfirmSheet({
  visible,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive,
  busy,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title} description={description}>
      <View style={styles.actions}>
        <Button
          label={confirmLabel}
          variant={destructive ? "danger" : "primary"}
          haptic={destructive ? "warning" : "press"}
          loading={busy}
          onPress={onConfirm}
        />
        <Button label={cancelLabel} variant="ghost" onPress={onCancel} disabled={busy} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: space.sm, paddingTop: space.sm },
});
