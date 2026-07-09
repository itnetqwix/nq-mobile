import { Platform, StyleSheet } from "react-native";
import { radii, space, themedShadow, typography, useTheme, useThemedStyles } from "../../theme";

/** Shared bottom-sheet / modal chrome for feature overlays (calling, capture, etc.). */
export function useOverlaySheetStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";

  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.background },
      backdrop: {
        flex: 1,
        backgroundColor: c.scrim,
        justifyContent: "flex-end",
      },
      sheet: {
        flex: 1,
        backgroundColor: c.background,
      },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
        backgroundColor: c.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.border,
      },
      headerSide: { width: 60 },
      headerTitle: { ...typography.titleSm, color: c.text, textAlign: "center" },
      headerSubtitle: { ...typography.caption, color: c.textMuted, marginTop: 2, textAlign: "center" },
      headerAction: { ...typography.bodyMd, fontWeight: "600", color: c.text },
      headerActionPrimary: { ...typography.bodyMd, fontWeight: "700", color: c.brandNavy, textAlign: "right" },
      headerActionMuted: { color: c.textMuted },
      body: { flex: 1 },
      tabsRow: {
        flexDirection: "row",
        paddingHorizontal: space.sm,
        paddingVertical: space.sm,
        backgroundColor: c.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.border,
        gap: space.sm,
      },
      tabBtn: {
        flex: 1,
        borderRadius: radii.sm,
        borderWidth: 1,
        borderColor: c.border,
        paddingVertical: space.sm,
        alignItems: "center",
        backgroundColor: c.surfaceElevated,
      },
      tabBtnActive: {
        borderColor: c.brandNavy,
        backgroundColor: c.brandNavy,
      },
      tabLabel: { ...typography.caption, fontWeight: "700", color: c.text },
      tabLabelActive: { color: c.brandTextOn },
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
        padding: space.sm,
      },
      cardActive: { borderColor: c.brandNavy, borderWidth: 2 },
      cardDisabled: { opacity: 0.45 },
      center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        padding: space.lg,
      },
      muted: { ...typography.bodySm, color: c.textMuted },
      warning: { ...typography.caption, color: c.danger },
      title: { ...typography.bodyMd, fontWeight: "600", color: c.text },
      meta: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      clearRow: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        backgroundColor: c.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.border,
      },
      clearText: { ...typography.bodySm, fontWeight: "600", color: c.danger, textAlign: "center" },
      bottomSheet: {
        backgroundColor: c.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        paddingHorizontal: space.md,
        paddingBottom: space.lg,
        maxHeight: "82%",
        ...(Platform.OS === "ios" ? themedShadow("lg", isDark) : { elevation: 8 }),
      },
      handle: {
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: c.neutral300,
        alignSelf: "center",
        marginTop: space.sm,
        marginBottom: space.xs,
      },
    })
  );
}
