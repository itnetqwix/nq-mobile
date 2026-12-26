import React, { useEffect, useRef } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/context/AuthContext";
import { useTrainerSoftGate } from "../verification/softGate/TrainerSoftGateContext";
import { floatingTabBarBottomInset } from "../../navigation/tabBarInsets";
import { navigationRef } from "../../navigation/navigationRef";
import { haptics } from "../../lib/haptics";
import { durations, radii } from "../../theme";
import { useAndroidKeyboardOverlap } from "../../lib/keyboard/useAndroidKeyboardOverlap";
import { meetingTheme } from "../calling/meetingTheme";
import AIFloatingButton from "./AIFloatingButton";
import AIAssistantScreen from "./AIAssistantScreen";
import { runAiAction, type AiAction } from "./aiActions";
import {
  hydrateZizzyHidden,
  writeZizzyHiddenToStorage,
} from "./zizzyPreference";
import {
  isLiveZizzyScreen,
  resolveZizzyScreen,
  walkRouteChain,
  ZIZZY_PLACES,
  type ZizzyScreenId,
} from "./zizzyScreens";
import { useZizzyStore, zizzyAvoidBottom } from "./zizzyStore";

type Host = "global" | "meeting";

export function syncZizzyNavScreen(opts?: { meetingJoined?: boolean }) {
  if (!navigationRef.isReady()) return;
  const threadOpen = useZizzyStore.getState().threadOpen;
  const { leaf, ancestorNames } = walkRouteChain(navigationRef.getRootState());
  // Don't overwrite context while Zizzy's stack screen is focused.
  if (leaf.name === "AIAssistant") return;
  const screen = resolveZizzyScreen(leaf, ancestorNames, {
    threadOpen,
    meetingJoined: opts?.meetingJoined,
  });
  useZizzyStore.getState().setNavScreen(screen);
}

export function openZizzyStack(screenId?: ZizzyScreenId) {
  if (!navigationRef.isReady()) return;
  const id = screenId ?? useZizzyStore.getState().navScreen;
  navigationRef.navigate("AIAssistant", { screenId: id });
}

export function ZizzyHost({
  host,
  screenId,
  sessionId,
}: {
  host: Host;
  /** Meeting host: live-lobby or live-lesson. Global host reads the nav store. */
  screenId?: ZizzyScreenId;
  sessionId?: string;
}) {
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  const { softGate } = useTrainerSoftGate();
  const open = useZizzyStore((s) => s.open);
  const stackOpen = useZizzyStore((s) => s.stackOpen);
  const hidden = useZizzyStore((s) => s.hidden);
  const navScreen = useZizzyStore((s) => s.navScreen);
  const meetingHosts = useZizzyStore((s) => s.meetingHosts);
  const avoid = useZizzyStore((s) => s.avoid);
  const covered = useZizzyStore((s) => Object.values(s.covered).some(Boolean));
  const avoidBottom = zizzyAvoidBottom(avoid);

  useEffect(() => {
    void hydrateZizzyHidden().then((v) => useZizzyStore.getState().setHidden(v));
  }, []);

  useEffect(() => {
    if (host !== "meeting") return;
    const { addMeetingHost, removeMeetingHost } = useZizzyStore.getState();
    addMeetingHost();
    return () => {
      removeMeetingHost();
      useZizzyStore.getState().setOpen(false);
      useZizzyStore.getState().clearAvoid("meeting");
      useZizzyStore.getState().clearAvoid("lobby");
    };
  }, [host]);

  const screen = host === "meeting" ? screenId ?? "live-lesson" : navScreen;
  const place = ZIZZY_PLACES[screen] ?? ZIZZY_PLACES.locker;
  const signedIn = status === "signedIn";
  const parked = host === "global" && meetingHosts > 0;
  const show =
    signedIn &&
    !hidden &&
    !softGate &&
    place.show &&
    !parked &&
    !(host === "global" && isLiveZizzyScreen(screen)) &&
    !(host === "global" && stackOpen) &&
    !(host === "global" && covered);

  const tabPad = floatingTabBarBottomInset(insets.bottom);
  const fabBottom =
    host === "meeting"
      ? Math.max(insets.bottom + 72, avoidBottom)
      : screen === "chat-thread"
        ? Math.max(insets.bottom + 12, avoidBottom)
        : tabPad + 12 + avoidBottom;

  useEffect(() => {
    if (host !== "global") return;
    if ((parked || !place.show) && open) useZizzyStore.getState().setOpen(false);
  }, [host, parked, place.show, open]);

  if (!show && !(host === "meeting" && open)) return null;

  const close = () => useZizzyStore.getState().setOpen(false);
  const hide = () => {
    haptics.warning();
    writeZizzyHiddenToStorage(true);
    useZizzyStore.getState().setHidden(true);
    close();
  };
  const onAction = (action: AiAction) => {
    close();
    if (host === "meeting") return;
    setTimeout(() => runAiAction(action), durations.base + 50);
  };

  const compact = place.openAs === "call-panel";

  const onFabPress = () => {
    haptics.tap();
    if (compact) {
      useZizzyStore.getState().setOpen(true);
      return;
    }
    openZizzyStack(screen);
  };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} collapsable={false}>
      {show && !(compact && open) ? (
        <AIFloatingButton
          onPress={onFabPress}
          bottom={fabBottom}
          slot={place.slot}
          compact={compact}
          followTabBar={host === "global" && screen !== "chat-thread"}
        />
      ) : null}

      {compact && open ? (
        <CallPanel bottom={fabBottom}>
          <AIAssistantScreen
            onClose={close}
            onHide={hide}
            screenId={screen}
            sessionId={sessionId}
            variant="call"
            onAction={onAction}
          />
        </CallPanel>
      ) : null}
    </View>
  );
}

/** The in-call assistant panel. The whole panel rises with the keyboard so it keeps its height. */
function CallPanel({ bottom, children }: { bottom: number; children: React.ReactNode }) {
  const ref = useRef<ViewInstance>(null);
  const { overlap, onLayout } = useAndroidKeyboardOverlap(ref);
  return (
    <View
      ref={ref}
      onLayout={onLayout}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      collapsable={false}
    >
      <View
        style={[
          styles.callPanel,
          {
            bottom: overlap > 0 ? Math.max(bottom, overlap + 8) : bottom,
            height: "34%",
            backgroundColor: meetingTheme.surfaceElevated,
            borderColor: meetingTheme.border,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  callPanel: {
    position: "absolute",
    left: 10,
    right: 10,
    borderRadius: radii.xl,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 240,
    maxHeight: "38%",
    zIndex: 45,
  },
});
