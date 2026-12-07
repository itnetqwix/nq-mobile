import { StyleSheet } from "react-native";
import { radii, space, ssoBrandColors } from "../../../theme";

/** One shape for every alternative sign-in button. Border colour follows Google's button guidelines. */
export const socialButtonStyle = StyleSheet.create({
  base: {
    width: "100%",
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.smd,
    paddingHorizontal: space.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: ssoBrandColors.googleBorder,
  },
}).base;
