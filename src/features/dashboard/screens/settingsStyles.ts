import { StyleSheet } from "react-native";
import { radii, space, typography, useThemedStyles } from "../../../theme";

export function useSettingsStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      pageHero: {
        paddingBottom: space.sm,
        gap: 4,
      },
      pageTitle: { ...typography.titleLg, color: palette.text },
      pageSub: { ...typography.bodySm, color: palette.textMuted, lineHeight: 20 },
      profileHeroCard: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: 1,
        borderColor: palette.border,
        padding: space.md,
        marginBottom: space.sm,
        position: "relative",
        overflow: "hidden",
      },
      profileHeroAccent: {
        position: "absolute",
        top: 0,
        right: 0,
        width: 120,
        height: 120,
        opacity: 0.05,
        borderRadius: 60,
        borderWidth: 3,
        transform: [{ scaleX: 2 }],
      },
      profileHeroRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      profileAvatarRing: {
        borderWidth: 2,
        borderRadius: 40,
        padding: 2,
      },
      profileHeroText: { flex: 1 },
      profileHeroName: { ...typography.titleMd },
      profileHeroEmail: { ...typography.bodySm, marginTop: 2 },
      profileHeroEditRow: {
        flexDirection: "row",
        alignItems: "center",
        marginTop: 6,
      },
      profileHeroEditLabel: { ...typography.captionStrong },
      balanceRow: {
        flexDirection: "row",
        gap: space.sm,
        marginBottom: space.sm,
      },
      balanceCard: {
        flex: 1,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: 1,
        borderColor: palette.border,
        padding: space.md,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      },
      balanceCardPressed: { opacity: 0.9 },
      balanceIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      },
      balanceText: { flex: 1 },
      balanceLabel: { ...typography.caption },
      balanceValue: { ...typography.bodyMdStrong, marginTop: 2 },
      sectionCard: { marginBottom: space.sm },
      searchWrap: { marginBottom: space.md },
      rightAdornmentRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      friendOverrideRow: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        gap: space.sm,
      },
      friendOverrideHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      friendOverrideName: {
        ...typography.bodyMdStrong,
        color: palette.text,
      },
      friendOverrideHint: {
        ...typography.caption,
        color: palette.textMuted,
      },
      friendOverrideControls: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: space.sm,
      },
      friendOverrideLabel: {
        ...typography.caption,
        color: palette.textMuted,
      },
    })
  );
}
