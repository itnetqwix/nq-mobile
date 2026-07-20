import React from "react";
import { NetQwixLoader } from "./NetQwixLoader";

/**
 * Full-screen loader while the app restores session or runs verification gate.
 * Tips + logo pulse via NetQwixLoader (cold splash stays BrandBootScreen).
 */
export function BrandedSessionLoader() {
  return (
    <NetQwixLoader
      variant="fullscreen"
      size="lg"
      motion="full"
      backdrop="solid"
      showTips
      message=""
    />
  );
}
