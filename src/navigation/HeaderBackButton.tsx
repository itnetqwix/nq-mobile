import { useNavigation } from "@react-navigation/native";
import React from "react";

import { BackButton } from "@/components/ui";
import { tryShellNestedBack } from "./shellNestedBackRegistry";

/**
 * Back control in the left slot of every nested screen header. iOS's native
 * swipe-back is disabled (`gestureEnabled: false` in `mainStackHeaderOptions`)
 * and `StackSwipeBackShell` owns the swipe pop, so this button is the only
 * always-visible way to leave a deep screen without using gestures.
 */
export function HeaderBackButton() {
  const navigation = useNavigation();

  return (
    <BackButton
      onPress={() => {
        if (tryShellNestedBack()) return;
        if (!navigation.canGoBack()) return;
        navigation.goBack();
      }}
    />
  );
}
