import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

/**
 * True only while the user can actually see the thread: the screen is focused AND the app
 * is in the foreground. Read receipts must be gated on this — the room component stays
 * mounted when you switch tabs or background the app, which used to mark messages "read"
 * for the sender while the recipient wasn't looking.
 */
export function useChatRoomActive() {
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);
  const active = focused && appActive;
  const activeRef = useRef(active);
  activeRef.current = active;
  return { active, activeRef };
}
