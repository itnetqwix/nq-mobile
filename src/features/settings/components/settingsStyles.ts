import { StyleSheet } from "react-native";
import { layout, radii, space, typography, useThemedStyles } from "../../../theme";

export function useSettingsStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      heroCard: {
        backgroundColor: palette.brandHero,
        borderRadius: radii.lg,
        overflow: "hidden",
      },
      heroTop: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.md,
      },
      heroText: { flex: 1, minWidth: 0, gap: space.xxs },
      heroName: { ...typography.titleMd, color: palette.brandTextOn },
      heroEmail: { ...typography.bodySm, color: palette.brandTextOn, opacity: 0.75 },
      heroEdit: {
        alignSelf: "flex-start",
        marginTop: space.xs,
        flexDirection: "row",
        alignItems: "center",
        gap: space.xxs,
        minHeight: layout.minTapTarget - space.sm,
        paddingHorizontal: space.smd,
        borderRadius: radii.pill,
        backgroundColor: palette.brandHeroTint,
      },
      heroEditLabel: { ...typography.captionStrong, color: palette.brandTextOn },
      heroStats: {
        flexDirection: "row",
        alignItems: "stretch",
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.brandHeroTint,
        backgroundColor: palette.brandHeroTint,
      },
      heroStat: {
        flex: 1,
        minHeight: layout.minTapTarget + space.sm,
        paddingVertical: space.smd,
        paddingHorizontal: space.md,
        justifyContent: "center",
        gap: space.xxs,
      },
      heroStatDivider: {
        width: StyleSheet.hairlineWidth,
        backgroundColor: palette.brandTextOn,
        opacity: 0.2,
        marginVertical: space.smd,
      },
      heroStatLabel: { ...typography.caption, color: palette.brandTextOn, opacity: 0.75 },
      heroStatValue: { ...typography.bodyMdStrong, color: palette.brandTextOn },
      topStack: { gap: space.md },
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
