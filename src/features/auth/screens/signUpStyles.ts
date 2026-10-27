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
        ...typography.label,
        color: palette.brandNavy,
      },
      brand: { alignItems: "center", marginTop: space.xs },
      progressWrap: { gap: space.sm, marginVertical: space.sm },
      progressHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
      progressStep: { ...typography.captionStrong, color: palette.textMuted },
      progressLabel: { ...typography.subtitle, color: palette.textHeading },
      sectionLabel: {
        ...typography.bodyMdStrong,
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
        ...typography.bodySm,
        color: palette.textMuted,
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
        paddingVertical: space.md,
        paddingHorizontal: space.md,
        gap: space.sm,
        borderRadius: radii.xl,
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
      chipText: { ...typography.subtitle, color: palette.text },
      chipTextSelected: { color: palette.brandAccent },
      tcpaRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        marginVertical: space.md,
      },
      tcpaText: {
        ...typography.bodySm,
        flex: 1,
        color: palette.textMuted,
      },
      backLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: space.sm,
      },
      back: { marginTop: space.lg, alignItems: "center" },
      link: { ...typography.label, color: palette.brandAccent },
      ssoVerified: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
      },
      ssoVerifiedText: { color: palette.success, ...typography.bodyMdStrong },
      ssoAvatarRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.xs,
      },
      ssoAvatarHint: {
        ...typography.bodySm,
        flex: 1,
        color: palette.textMuted,
      },
    })
  );
}
