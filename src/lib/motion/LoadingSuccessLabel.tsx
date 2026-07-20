import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

type Props = {
  loading?: boolean;
  success?: boolean;
  color: string;
  children: React.ReactNode;
};

/** Spinner → checkmark for pay / submit buttons. */
export function LoadingSuccessLabel({ loading, success, color, children }: Props) {
  if (success) {
    return (
      <View style={styles.row}>
        <Ionicons name="checkmark-circle" size={22} color={color} />
      </View>
    );
  }
  if (loading) {
    return <ActivityIndicator color={color} />;
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
});
