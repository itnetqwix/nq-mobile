import { StyleSheet } from "react-native";
import { radii, space, typography, useThemedStyles } from "../../../theme";
import { FONT_BOLD, FONT_EXTRABOLD } from "../../../theme/fonts";

export function useSettingsStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      pageHero: {
        paddingBottom: space.sm,
        gap: 4,
      },
      pageTitle: {
        fontSize: 24,
        lineHeight: 30,
        fontFamily: FONT_EXTRABOLD,
        fontWeight: "800",
        color: palette.brandNavy ?? palette.text,
      },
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
      profileHeroName: { ...typography.titleMd, fontFamily: FONT_BOLD, fontWeight: "700" },
      profileHeroEmail: { ...typography.bodySm, marginTop: 2 },
      profileHeroEditRow: {
        flexDirection: "row",
        alignItems: "center",
        marginTop: 6,
      },
      profileHeroEditLabel: { ...typography.caption, fontFamily: FONT_BOLD, fontWeight: "700" },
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
      balanceValue: { ...typography.bodyMd, fontFamily: FONT_BOLD, fontWeight: "700", marginTop: 2 },
      sectionCard: { marginBottom: space.sm },
      searchCard: { marginBottom: space.sm },
      searchInputWrap: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        borderWidth: 1,
        borderRadius: radii.pill,
        paddingHorizontal: space.sm,
        minHeight: 42,
      },
      searchInput: {
        flex: 1,
        ...typography.bodyMd,
        paddingVertical: 0,
      },
      suggestionWrap: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginTop: 10,
      },
      suggestionChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        maxWidth: "100%",
      },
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
        ...typography.bodyMd,
        fontFamily: FONT_BOLD, fontWeight: "700",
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
