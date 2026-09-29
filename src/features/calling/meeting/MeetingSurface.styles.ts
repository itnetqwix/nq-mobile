import { StyleSheet } from "react-native";

import { meetingTheme } from "../meetingTheme";

export const meetingSurfaceStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: meetingTheme.background,
  },
  peerScreenshotChip: {
    position: "absolute",
    left: 12,
    maxWidth: "52%",
    // zIndex above connection-quality pill (50) so it is always readable
    zIndex: 52,
    elevation: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: meetingTheme.overlayStrong,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  peerScreenshotChipText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 14,
  },
});
