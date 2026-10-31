import type { UseQueryResult } from "@tanstack/react-query";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { space, typography, useThemeColors } from "../../../theme";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";
import { CLIP_LIMIT_MESSAGE, MAX_CLIPS, clipsContinueLabel } from "../../instant-lesson/booking-wizard/constants";
import { useSharedStepStyles } from "./sharedStepStyles";
import { LockerClipTile } from "../../instant-lesson/components/LockerClipTile";
import { Icon } from "@/components/ui";

type Props = {
  clipsQuery: UseQueryResult<ClipRow[], Error>;
  flatClips: ClipRow[];
  selectedClipIds: string[];
  onToggleClip: (id: string) => void;
  onNext: () => void;
  /** Web parity: tiles lock only while a request is in flight. */
  submitting?: boolean;
  /** Review-page mode: collapsible optional section, no Continue button (the pinned bar continues). */
  embedded?: boolean;
  /** Set false when the parent pins `WizardClipsContinueButton` in a footer. */
  showContinueButton?: boolean;
};

/** Continue CTA for the clips step; wizards pin it in a footer so it stays reachable while scrolling videos. */
export function WizardClipsContinueButton({
  selectedCount,
  submitting = false,
  onPress,
  style,
}: {
  selectedCount: number;
  submitting?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  return (
    <Pressable
      testID="wizard-clips-continue"
      style={[sharedStepStyles.primaryBtn, style, submitting && sharedStepStyles.btnDisabled]}
      onPress={onPress}
      disabled={submitting}
      accessibilityRole="button"
    >
      <Text style={sharedStepStyles.primaryBtnText}>{clipsContinueLabel(selectedCount)}</Text>
      <Icon name="arrow-forward" size={18} color={c.brandTextOn} />
    </Pressable>
  );
}

/** Web InstantClipsStep parity — the wizard's page sheet scrolls, so no nested list. */
export function WizardStepClips({
  clipsQuery,
  flatClips,
  selectedClipIds,
  onToggleClip,
  onNext,
  submitting = false,
  embedded = false,
  showContinueButton = true,
}: Props) {
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  // Root toasts render beneath the page-sheet Modal, so the limit notice lives inline.
  const [limitHint, setLimitHint] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const showBody = !embedded || expanded;
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
  }, []);

  const handleToggle = useCallback(
    (id: string) => {
      if (!selectedClipIds.includes(id) && selectedClipIds.length >= MAX_CLIPS) {
        setLimitHint(true);
        if (hintTimer.current) clearTimeout(hintTimer.current);
        hintTimer.current = setTimeout(() => setLimitHint(false), 2500);
        return;
      }
      setLimitHint(false);
      onToggleClip(id);
    },
    [selectedClipIds, onToggleClip]
  );

  return (
    <View testID="wizard-step-clips" style={sharedStepStyles.card}>
      <Pressable
        onPress={embedded ? () => setExpanded((v) => !v) : undefined}
        disabled={!embedded}
        accessibilityRole={embedded ? "button" : undefined}
        accessibilityState={embedded ? { expanded } : undefined}
        style={styles.headerRow}
      >
        <Text style={sharedStepStyles.sectionTitle}>Videos (optional)</Text>
        <View style={styles.headerRight}>
          <Text style={sharedStepStyles.mutedSmall}>
            {selectedClipIds.length}/{MAX_CLIPS}
          </Text>
          {embedded ? (
            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
          ) : null}
        </View>
      </Pressable>
      {showBody ? (
        <Text style={sharedStepStyles.muted}>
          Pick up to {MAX_CLIPS} clips from your locker, including videos shared with you.
          {embedded ? "" : " You'll review everything before payment on the next steps."}
        </Text>
      ) : null}

      {!embedded && showContinueButton ? (
        <WizardClipsContinueButton
          selectedCount={selectedClipIds.length}
          submitting={submitting}
          onPress={onNext}
        />
      ) : null}

      {!showBody ? null : clipsQuery.isLoading ? (
        <ActivityIndicator color={c.iconPrimary} style={{ marginVertical: space.lg }} />
      ) : clipsQuery.isError ? (
        <View style={{ gap: space.xs }}>
          <Text style={sharedStepStyles.muted}>
            Could not load your clips. You can continue without videos.
          </Text>
          <Pressable
            onPress={() => void clipsQuery.refetch()}
            style={styles.retry}
            accessibilityRole="button"
          >
            <Text style={[typography.button, { color: c.brandNavy }]}>Retry</Text>
          </Pressable>
        </View>
      ) : flatClips.length === 0 ? (
        <Text style={sharedStepStyles.muted}>
          No clips in your locker yet. You can continue without videos.
        </Text>
      ) : (
        <View style={styles.grid}>
          {flatClips.map((clip, index) => {
            const id = String(clip._id);
            return (
              <LockerClipTile
                key={`wizard-clip-${id}-${index}`}
                clip={clip}
                selected={selectedClipIds.includes(id)}
                disabled={submitting}
                onToggle={handleToggle}
              />
            );
          })}
        </View>
      )}

      {limitHint ? (
        <Text
          style={[typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {CLIP_LIMIT_MESSAGE}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: space.xs },
  grid: {
    marginTop: space.sm,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
  },
  retry: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
