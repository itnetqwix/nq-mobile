import { StyleSheet } from "react-native";
import { radii, shadows, space, typography, useThemedStyles } from "../../../theme";

export const PLAN_HERO_HEIGHT = 180;

export function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      listHeader: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.md,
        paddingHorizontal: 2,
      },
      listHeaderText: {
        ...typography.titleMd,
        color: palette.textHeading,
      },
      searchBar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        borderWidth: 1,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        marginBottom: space.sm,
        minHeight: 44,
      },
      searchBarActive: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      searchInput: {
        flex: 1,
        ...typography.bodyMd,
        paddingVertical: 0,
      },
      filterRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
        marginBottom: space.sm,
      },
      filterChip: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.pill,
        borderWidth: 1,
        minHeight: 44,
        justifyContent: "center",
      },
      filterChipOn: {
        shadowColor: palette.text,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
        elevation: 1,
      },
      filterChipText: {
        ...typography.labelStrong,
      },
      emptyFilterBox: {
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.lg,
        paddingHorizontal: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
      },
      emptyFilter: {
        ...typography.bodySm,
        color: palette.textMuted,
        textAlign: "center",
      },
      planList: {
        gap: space.md,
      },
      planCard: {
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        overflow: "hidden",
        ...shadows.sm,
      },
      planCardMain: {
        flexDirection: "column",
      },
      planCardPressed: {
        opacity: 0.94,
        transform: [{ scale: 0.995 }],
        backgroundColor: palette.surfaceMuted,
      },
      recordingShareFooter: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        backgroundColor: palette.surfaceMuted,
      },
      planHero: {
        width: "100%",
        height: PLAN_HERO_HEIGHT,
        flexShrink: 0,
        position: "relative",
        backgroundColor: palette.surfaceMuted,
      },
      planHeroPlaceholder: {
        flex: 1,
        height: PLAN_HERO_HEIGHT,
        alignItems: "center",
        justifyContent: "center",
      },
      heroProcessingOverlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.mediaScrimLight,
        gap: 6,
        paddingHorizontal: space.xs,
      },
      heroProcessingText: {
        ...typography.captionStrong,
        color: palette.brandTextOn,
        textAlign: "center",
      },
      heroBadgeRow: {
        position: "absolute",
        left: space.sm,
        bottom: space.sm,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
        maxWidth: "70%",
      },
      playOverlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
      },
      previewCircle: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.mediaScrimLight,
        alignItems: "center",
        justifyContent: "center",
      },
      editFab: {
        position: "absolute",
        top: space.sm,
        right: space.sm,
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceOnMediaStrong,
        borderWidth: 1,
        borderColor: palette.borderSubtle,
      },
      planBody: {
        flex: 1,
        minWidth: 0,
        padding: space.md,
        gap: space.sm,
      },
      planTitleRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.xs,
      },
      badgeDraft: {
        backgroundColor: palette.warningSubtle,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeDraftText: {
        ...typography.captionStrong,
        color: palette.warningText,
      },
      badgeUpdated: {
        backgroundColor: palette.brandSubtle,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeUpdatedText: {
        ...typography.captionStrong,
        color: palette.brandNavy,
      },
      badgePending: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        backgroundColor: palette.surfaceMuted,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgePendingText: {
        ...typography.captionStrong,
        color: palette.brandNavy,
      },
      badgeKind: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeKindText: {
        ...typography.captionStrong,
      },
      metaText: {
        ...typography.bodySm,
        color: palette.textMuted,
      },
      planTitle: {
        ...typography.titleSm,
        color: palette.textHeading,
        lineHeight: 22,
        flex: 1,
      },
      updatedHint: {
        ...typography.captionStrong,
        color: palette.brandNavy,
        marginTop: 4,
      },
      peopleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      peopleMeta: {
        flex: 1,
        minWidth: 0,
        gap: 2,
      },
      peopleText: {
        ...typography.label,
        color: palette.text,
      },
      peopleDate: {
        ...typography.caption,
        color: palette.textMuted,
      },
      chipRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: space.sm,
      },
      processingChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radii.pill,
      },
      processingChipText: {
        ...typography.labelStrong,
      },
      shareRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: space.md,
        rowGap: space.sm,
      },
      shareLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: 44,
      },
      shareLinkText: {
        ...typography.labelStrong,
        color: palette.brand,
      },
    })
  );
}
