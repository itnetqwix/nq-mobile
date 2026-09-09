import type { UseQueryResult } from "@tanstack/react-query";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MorphRefreshHeader } from "../../../../components/ui";
import { useMorphRefreshBundle } from "../../../../lib/refresh/useMorphRefreshBundle";
import { space, useThemeColors } from "../../../../theme";
import type { ClipRow } from "../../instantLessonClipsApi";
import { MAX_CLIPS } from "../constants";
import { useSharedStepStyles } from "../sharedStepStyles";
import { LockerClipTile } from "../../components/LockerClipTile";
import { Icon } from "@/components/ui";

type Props = {
  clipsQuery: UseQueryResult<ClipRow[], Error>;
  flatClips: ClipRow[];
  selectedClipIds: string[];
  onToggleClip: (id: string) => void;
  onSkip: () => void;
  onNext: () => void;
};

export function WizardStepClips({
  clipsQuery,
  flatClips,
  selectedClipIds,
  onToggleClip,
  onSkip,
  onNext,
}: Props) {
  const c = useThemeColors();
  const sharedStepStyles = useSharedStepStyles();
  const morph = useMorphRefreshBundle(
    () => clipsQuery.refetch(),
    clipsQuery.isRefetching
  );

  return (
    <View testID="wizard-step-clips" style={sharedStepStyles.card}>
      <View style={styles.headerRow}>
        <Text style={sharedStepStyles.sectionTitle}>Videos (optional)</Text>
        <Text style={sharedStepStyles.mutedSmall}>
          {selectedClipIds.length}/{MAX_CLIPS}
        </Text>
      </View>
      <Text style={sharedStepStyles.muted}>
        Pick up to {MAX_CLIPS} clips from your locker, including videos shared with you.
      </Text>

      {clipsQuery.isLoading ? (
        <ActivityIndicator color={c.iconPrimary} style={{ marginVertical: space.lg }} />
      ) : clipsQuery.isError ? (
        <Text style={sharedStepStyles.muted}>
          Could not load your clips. Pull down to retry or skip and add them later.
        </Text>
      ) : flatClips.length === 0 ? (
        <Text style={sharedStepStyles.muted}>No clips yet. You can skip and add them later.</Text>
      ) : (
        <View style={styles.clipScrollWrap}>
          <MorphRefreshHeader {...morph.headerProps} />
          <ScrollView
            nestedScrollEnabled
            style={styles.clipScroll}
            onScroll={morph.onMorphScroll}
            scrollEventThrottle={morph.scrollEventThrottle}
            refreshControl={
              <RefreshControl
                refreshing={morph.refreshing}
                onRefresh={morph.onRefreshControl}
                tintColor={c.brandAccent}
                colors={[c.brandAccent]}
              />
            }
          >
            <View style={styles.grid}>
              {flatClips.map((clip, index) => {
                const id = String(clip._id);
                const selected = selectedClipIds.includes(id);
                const atMax = selectedClipIds.length >= MAX_CLIPS && !selected;
                return (
                  <LockerClipTile
                    key={`wizard-clip-${id}-${index}`}
                    clip={clip}
                    selected={selected}
                    disabled={atMax}
                    onToggle={onToggleClip}
                  />
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}

      <View style={sharedStepStyles.rowGap}>
        <Pressable testID="wizard-clips-skip" style={sharedStepStyles.secondaryBtn} onPress={onSkip}>
          <Text style={sharedStepStyles.secondaryBtnText}>Skip clips</Text>
        </Pressable>
        <Pressable style={sharedStepStyles.primaryBtn} onPress={onNext}>
          <Text style={sharedStepStyles.primaryBtnText}>Next: review</Text>
          <Icon name="arrow-forward" size={18} color={c.brandTextOn} />
        </Pressable>
      </View>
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
  clipScrollWrap: { marginTop: space.sm },
  clipScroll: { maxHeight: 320 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: space.sm,
    paddingBottom: space.sm,
  },
});
