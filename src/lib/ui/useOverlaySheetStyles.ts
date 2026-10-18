import { Platform, StyleSheet } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";
import { layout, radii, space, themedShadow, typography, useTheme, useThemedStyles } from "../../theme";

/** iOS pageSheet already clears the status bar — don't stack full insets.top (~59pt). */
export function pageSheetPaddingTop(insets: EdgeInsets, extra = 0): number {
  return (Platform.OS === "ios" ? space.sm : insets.top) + extra;
}

export function pageSheetPaddingBottom(insets: EdgeInsets, extra = 0): number {
  return insets.bottom + extra;
}

export function pageSheetKeyboardOffset(insets: EdgeInsets, extra = 8): number {
  return pageSheetPaddingTop(insets, extra);
}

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
      headerSide: {
        width: layout.minTapTarget,
        minHeight: layout.minTapTarget,
        alignItems: "center",
        justifyContent: "center",
      },
      headerTitle: { ...typography.titleSm, color: c.text, textAlign: "center" },
      headerSubtitle: { ...typography.caption, color: c.textMuted, marginTop: 2, textAlign: "center" },
      headerAction: { ...typography.subtitle, color: c.text },
      headerActionPrimary: { ...typography.button, color: c.brandNavy, textAlign: "right" },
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
      tabLabel: { ...typography.label, color: c.text },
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
      title: { ...typography.subtitle, color: c.text },
      meta: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      clearRow: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        backgroundColor: c.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.border,
      },
      clearText: { ...typography.label, color: c.danger, textAlign: "center" },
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
