import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useThemeColors } from "../../../theme";
import { Icon } from "@/components/ui";

export type ChatDeliveryStatus = "sending" | "sent" | "delivered" | "read" | "failed";

type Props = {
  status?: string;
  pending?: boolean;
  failed?: boolean;
  /** Outgoing (trainer/trainee own) bubbles use light ticks on brand fill. */
  isMine?: boolean;
};

/**
 * WhatsApp-style delivery ticks for 1:1 chat.
 * Single gray = sent · double gray = delivered · double blue = read.
 */
export function ChatMessageStatus({ status, pending, failed, isMine = true }: Props) {
  const c = useThemeColors();

  if (failed || status === "failed") {
    return (
      <View style={styles.row}>
        <Icon name="alert-circle" size={14} color={c.danger} />
      </View>
    );
  }

  if (pending || status === "sending") {
    return (
      <View style={styles.row}>
        <ActivityIndicator size={10} color={c.chatStatusMuted} />
      </View>
    );
  }

  // Outgoing bubbles are a pale (light) / deep (dark) blue, not the brand fill, so white
  // ticks were invisible and "sent" vs "read" looked identical. Grey = sent/delivered
  // (single vs double check), blue = read, in both themes.
  const sentColor = c.textMuted;
  const deliveredColor = c.textMuted;
  const readColor = c.chatStatusRead;

  if (!status || status === "sent") {
    return (
      <View style={styles.row}>
        <Icon name="checkmark" size={15} color={sentColor} />
      </View>
    );
  }

  if (status === "delivered") {
    return (
      <View style={styles.row}>
        <Icon name="checkmark-done" size={15} color={deliveredColor} />
      </View>
    );
  }

  if (status === "read") {
    return (
      <View style={styles.row}>
        <Icon name="checkmark-done" size={15} color={readColor} />
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  row: {
    marginLeft: 3,
    minWidth: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
