import { useEffect } from "react";
import { useIsFocused } from "@react-navigation/native";
import { useTour } from "./TourContext";

/** Render once on the Home/Locker screen: starts the due tour a beat after it is focused. */
export function LockerTourTrigger() {
  const focused = useIsFocused();
  const { maybeStart } = useTour();
  useEffect(() => {
    if (!focused) return;
    // Let the Locker chips and tab bar lay out before measuring.
    const t = setTimeout(maybeStart, 900);
    return () => clearTimeout(t);
  }, [focused, maybeStart]);
  return null;
}
