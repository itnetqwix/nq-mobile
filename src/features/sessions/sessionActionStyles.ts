import { StyleSheet } from "react-native";
import { radii, space, typography, useThemedStyles } from "../../theme";

export function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      sheet: { maxHeight: "92%", paddingHorizontal: 0, paddingBottom: 0 },
      header: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
      },
      headerCopy: { flex: 1, gap: space.xs },
      scroll: { flexGrow: 0, flexShrink: 1 },
      scrollContent: { paddingTop: space.sm, paddingBottom: space.xl },
      outcomeBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.lg,
        marginBottom: space.smd,
        padding: space.smd,
        borderRadius: radii.md,
        backgroundColor: palette.dangerSubtle,
      },
      outcomeBannerBody: { ...typography.bodyMdStrong, color: palette.dangerText, flex: 1 },
      hint: {
        ...typography.caption,
        color: palette.textMuted,
        marginHorizontal: space.lg,
        marginTop: space.smd,
      },
      policy: { marginTop: space.lg },
      waitingBox: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.lg,
        marginTop: space.smd,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.warningSubtle,
      },
      waitingText: { ...typography.bodySm, color: palette.warningText, flex: 1 },
      rescheduleCard: {
        marginHorizontal: space.lg,
        marginTop: space.smd,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.warningSubtle,
        borderWidth: 1,
        borderColor: palette.warning,
        gap: space.sm,
      },
      rescheduleTitle: { ...typography.labelStrong, color: palette.text },
      rescheduleBody: { ...typography.bodySm, color: palette.text },
      bookingRef: {
        ...typography.caption,
        color: palette.textMuted,
        textAlign: "center",
        marginTop: space.lg,
      },
      footer: {
        paddingHorizontal: space.lg,
        paddingTop: space.smd,
        gap: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      footerRow: { flexDirection: "row", gap: space.sm },
      footerHint: { ...typography.caption, color: palette.textMuted, textAlign: "center" },
    })
  );
}
