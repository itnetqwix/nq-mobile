import React, { useEffect, useState } from "react";
import { BrandBootScreen } from "../components/splash";
import { ThemedNavigationContainer } from "./ThemedNavigationContainer";

/**
 * Waits one frame before mounting React Navigation so the splash hand-off
 * does not race native screen setup on device builds.
 * (Avoid deprecated InteractionManager.runAfterInteractions.)
 */
export function DeferredNavigation() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const backup = setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 400);

    const frame = requestAnimationFrame(() => {
      // One more frame after paint — equivalent to “after interactions” for boot.
      requestAnimationFrame(() => {
        if (!cancelled) setReady(true);
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(backup);
    };
  }, []);

  if (!ready) {
    // Continue the branded splash (no entrance replay) so the hand-off to
    // navigation looks seamless instead of flashing a separate spinner.
    return <BrandBootScreen animateIn={false} />;
  }

  return <ThemedNavigationContainer />;
}
