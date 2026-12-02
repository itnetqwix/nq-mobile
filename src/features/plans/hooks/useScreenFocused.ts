import { NavigationContext } from "@react-navigation/native";
import { useContext, useEffect, useState } from "react";

/**
 * True while the surrounding screen is focused. Tab screens stay mounted when you switch
 * tabs, so an unfocused screen must not "show" a prompt the user cannot see.
 * Outside a navigator (e.g. a root modal) there is no focus concept, so this is true.
 */
export function useScreenFocused(): boolean {
  const nav = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => (nav ? nav.isFocused() : true));
  useEffect(() => {
    if (!nav) return;
    setFocused(nav.isFocused());
    const off1 = nav.addListener("focus", () => setFocused(true));
    const off2 = nav.addListener("blur", () => setFocused(false));
    return () => {
      off1();
      off2();
    };
  }, [nav]);
  return nav ? focused : true;
}
