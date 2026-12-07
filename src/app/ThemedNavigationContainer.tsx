import { NavigationContainer, type Theme as NavigationTheme } from "@react-navigation/native";
import React, { useMemo, useRef } from "react";
import { navigationRef } from "../navigation/navigationRef";
import { AppStatusBar } from "../theme/AppStatusBar";
import { buildNavigationTheme } from "../theme/navigationTheme";
import { useTheme } from "../theme/ThemeContext";
import { RootNavigator } from "../navigation/RootNavigator";
import { signalAppShellReady } from "../components/splash/splashHandoff";
import { trackMobileScreen } from "../lib/posthog";
import { setSentryScreen } from "../lib/sentry";
import { syncZizzyNavScreen } from "../features/ai/ZizzyHost";
import { setTabBarHidden } from "../navigation/TabBarScrollContext";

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
        setSentryScreen(routeNameRef.current);
        trackMobileScreen(routeNameRef.current);
        syncZizzyNavScreen();
        // First screen is mounted: lets the splash dissolve over a finished Locker / intro / sign-in.
        signalAppShellReady();
      }}
      onStateChange={() => {
        const current = navigationRef.getCurrentRoute()?.name;
        if (routeNameRef.current !== current) {
          routeNameRef.current = current;
          setSentryScreen(current);
          trackMobileScreen(current);
        }
        // A new screen starts with the tab bar (and Zizzy) back in place.
        setTabBarHidden(false);
        syncZizzyNavScreen();
      }}
    >
      <AppStatusBar />
      {children ?? <RootNavigator />}
    </NavigationContainer>
  );
}
