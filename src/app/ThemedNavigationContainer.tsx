import { NavigationContainer, type Theme as NavigationTheme } from "@react-navigation/native";
import React, { useMemo, useRef } from "react";
import { navigationRef } from "../navigation/navigationRef";
import { AppStatusBar } from "../theme/AppStatusBar";
import { buildNavigationTheme } from "../theme/navigationTheme";
import { useTheme } from "../theme/ThemeContext";
import { RootNavigator } from "../navigation/RootNavigator";
import { signalAppShellReady } from "../components/splash/splashHandoff";
import { setClarityScreenName } from "../lib/clarity";
import { setSentryScreen } from "../lib/sentry";
import { syncZizzyNavScreen } from "../features/ai/ZizzyHost";

type Props = {
  children?: React.ReactNode;
};

/** Navigation shell with React Navigation theme derived from app ThemeProvider. */
export function ThemedNavigationContainer({ children }: Props) {
  const { scheme, colors } = useTheme();
  const routeNameRef = useRef<string | undefined>(undefined);
  const navTheme = useMemo<NavigationTheme>(
    () => buildNavigationTheme(scheme, colors),
    [scheme, colors]
  );

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      onReady={() => {
        routeNameRef.current = navigationRef.getCurrentRoute()?.name;
        setClarityScreenName(routeNameRef.current);
        setSentryScreen(routeNameRef.current);
        syncZizzyNavScreen();
        // First screen is mounted: lets the splash dissolve over a finished Locker / intro / sign-in.
        signalAppShellReady();
      }}
      onStateChange={() => {
        const current = navigationRef.getCurrentRoute()?.name;
        if (routeNameRef.current !== current) {
          routeNameRef.current = current;
          setClarityScreenName(current);
          setSentryScreen(current);
        }
        syncZizzyNavScreen();
      }}
    >
      <AppStatusBar />
      {children ?? <RootNavigator />}
    </NavigationContainer>
  );
}
