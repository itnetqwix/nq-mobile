import { StyleSheet } from "react-native";
import { radii, space, typography, useThemedStyles } from "../../../theme";

export function useSignUpStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      scrollContent: { flexGrow: 1 },
      referralBanner: {
        marginTop: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.brandAccentSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccent,
      },
      referralBannerText: {
        ...typography.bodySm,
        color: palette.brandNavy,
        fontWeight: "600",
      },
      brand: { alignItems: "center", marginTop: space.xs },
      stepRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "nowrap",
        gap: 2,
        marginVertical: space.sm,
      },
      pill: {
        flexShrink: 1,
        minWidth: 0,
        paddingHorizontal: 6,
        paddingVertical: 5,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      pillActive: {
        backgroundColor: palette.brandAccentSubtle,
        borderColor: palette.brandAccent,
      },
      pillDone: { borderColor: palette.success },
      pillText: { fontSize: 10, fontWeight: "600", color: palette.textMuted },
      pillTextActive: { color: palette.brandNavy },
      sectionLabel: {
        fontSize: 14,
        fontWeight: "600",
        marginBottom: space.sm,
        color: palette.text,
      },
      row: {
        flexDirection: "row",
        gap: space.sm,
        marginBottom: space.md,
        flexWrap: "wrap",
      },
      categoryHint: {
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
        marginBottom: space.sm,
      },
      categoryPickerScroll: {
        maxHeight: 340,
        marginBottom: space.sm,
      },
      categoryPickerContent: {
        paddingBottom: space.sm,
      },
      chip: {
        flex: 1,
        minWidth: 120,
        paddingVertical: 14,
        paddingHorizontal: 14,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        alignItems: "center",
      },
      chipSelected: {
        borderColor: palette.brandAccent,
        backgroundColor: palette.brandAccentSubtle,
      },
      chipDisabled: {
        opacity: 0.4,
      },
      chipText: { color: palette.text, fontWeight: "600" },
      chipTextSelected: { color: palette.brandAccent },
      tcpaRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginVertical: space.md,
      },
      tcpaText: {
        flex: 1,
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
      },
      backLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: space.sm,
      },
      back: { marginTop: space.lg, alignItems: "center" },
      link: { color: palette.brandAccent, fontWeight: "600" },
      ssoVerified: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
      },
      ssoVerifiedText: { color: palette.success, fontWeight: "600", fontSize: 14 },
      ssoAvatarRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.xs,
      },
      ssoAvatarHint: {
        flex: 1,
        fontSize: 13,
        color: palette.textMuted,
        lineHeight: 18,
      },
    })
  );
}
