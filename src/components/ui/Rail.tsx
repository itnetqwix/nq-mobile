import React from "react";
import { FlatList, StyleSheet, View, type ListRenderItem, type StyleProp, type ViewStyle } from "react-native";
import { space } from "../../theme";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { SectionHeader } from "./SectionHeader";

export type RailProps<T> = {
  title: string;
  subtitle?: string;
  /** Shows a "See all" link in the header when set. */
  onSeeAll?: () => void;
  data: readonly T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T, index: number) => string;
  /** When true, renders `renderSkeleton` `skeletonCount` times instead of data. */
  loading?: boolean;
  renderSkeleton?: () => React.ReactElement;
  skeletonCount?: number;
  /** Rendered instead of the rail when not loading and `data` is empty. Omit to hide the rail. */
  empty?: React.ReactElement | null;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

/**
 * Titled horizontal carousel (Zomato/Blinkit-style "rail"): section header
 * with optional "See all", then a snapping horizontal list.
 */
export function Rail<T>({
  title,
  subtitle,
  onSeeAll,
  data,
  renderItem,
  keyExtractor,
  loading,
  renderSkeleton,
  skeletonCount = 3,
  empty = null,
  contentContainerStyle,
}: RailProps<T>) {
  if (!loading && data.length === 0) return empty;

  const header = (
    <SectionHeader
      label={title}
      subtitle={subtitle}
      variant="title"
      trailing={
        onSeeAll ? (
          <PressableScale
            onPress={onSeeAll}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`See all ${title}`}
          >
            <AppText variant="labelStrong" tone="accent">
              See all
            </AppText>
          </PressableScale>
        ) : undefined
      }
    />
  );

  if (loading && renderSkeleton) {
    return (
      <View>
        {header}
        <View style={[styles.strip, styles.skeletonRow]}>
          {Array.from({ length: skeletonCount }, (_, i) => (
            <View key={i}>{renderSkeleton()}</View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View>
      {header}
      <FlatList
        horizontal
        data={data as T[]}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        nestedScrollEnabled
        contentContainerStyle={[styles.strip, contentContainerStyle]}
        ItemSeparatorComponent={Gap}
      />
    </View>
  );
}

function Gap() {
  return <View style={{ width: space.smd }} />;
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: space.md, paddingVertical: space.xs },
  skeletonRow: { flexDirection: "row", gap: space.smd, overflow: "hidden" },
});
