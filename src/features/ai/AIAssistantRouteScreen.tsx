import React, { useCallback, useLayoutEffect } from "react";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../../navigation/types";
import { durations } from "../../theme";
import { haptics } from "../../lib/haptics";
import AIAssistantScreen from "./AIAssistantScreen";
import { runAiAction, type AiAction } from "./aiActions";
import { writeZizzyHiddenToStorage } from "./zizzyPreference";
import { useZizzyStore } from "./zizzyStore";
import type { ZizzyScreenId } from "./zizzyScreens";

type Props = NativeStackScreenProps<RootStackParamList, "AIAssistant">;

/**
 * Root-stack Zizzy chat. Opened from the FAB on tabs; back pops like any other screen.
 * Live lessons keep the overlay panel in ZizzyHost instead.
 */
export function AIAssistantRouteScreen({ navigation, route }: Props) {
  const navScreen = useZizzyStore((s) => s.navScreen);
  const screenId =
    (route.params?.screenId as ZizzyScreenId | undefined) ?? navScreen;

  useLayoutEffect(() => {
    useZizzyStore.getState().setStackOpen(true);
    return () => {
      useZizzyStore.getState().setStackOpen(false);
    };
  }, []);

  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate("Main");
  }, [navigation]);

  const hide = useCallback(() => {
    haptics.warning();
    writeZizzyHiddenToStorage(true);
    useZizzyStore.getState().setHidden(true);
    close();
  }, [close]);

  const onAction = useCallback(
    (action: AiAction) => {
      close();
      setTimeout(() => runAiAction(action), durations.base + 50);
    },
    [close]
  );

  return (
    <AIAssistantScreen
      onClose={close}
      onHide={hide}
      screenId={screenId}
      variant="stack"
      onAction={onAction}
    />
  );
}
