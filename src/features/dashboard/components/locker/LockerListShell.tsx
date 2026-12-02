import React from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClipCardSkeleton, EmptyState, MorphRefreshHeader, SkeletonGroup, type SkeletonGroupProps } from "../../../../components/ui";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { useMorphRefreshBundle } from "../../../../lib/refresh/useMorphRefreshBundle";
import { space, useThemeColors, useThemedStyles } from "../../../../theme";
import { useFloatingTabBarBottomInset } from "../../../../navigation/useFloatingTabBarBottomInset";

type Props = {
  loading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  skeletonRows?: number;
  /** Override the per-row skeleton — defaults to `ClipCardSkeleton`. */
  renderSkeletonRow?: SkeletonGroupProps["renderRow"];
  /** Optional branded footer (reduces default bottom padding). */
  listFooter?: React.ReactNode;
  /** When false, skip top safe-area padding (parent stack header already applies insets). */
  applyTopSafeArea?: boolean;
};

export function LockerListShell({
  loading,
  isError,
  error,
  onRetry,
  refreshing,
  onRefresh,
  toolbar,
  children,
  contentStyle,
  skeletonRows = 3,
  renderSkeletonRow,
  listFooter,
  applyTopSafeArea = true,
}: Props) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const morph = useMorphRefreshBundle(onRefresh, refreshing);
  const bottomPad = useFloatingTabBarBottomInset(listFooter ? space.xs : space.md);
  const topPad = applyTopSafeArea ? Math.max(insets.top, space.sm) : 0;
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      toolbar: {
        paddingTop: 0,
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      scroll: { flex: 1 },
      content: {
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        gap: space.sm,
      },
      skeletonWrap: {
        flex: 1,
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        gap: space.sm,
      },
      errorBox: {
        flex: 1,
        padding: space.lg,
        justifyContent: "center",
        alignItems: "center",
        gap: space.md,
      },
    })
  );

  const toolbarBlock = toolbar ? (
      <View style={styles.toolbar}>{toolbar}</View>
    ) : null;

  // One stable tree: the toolbar (and its tab state) stays mounted while only the body
  // swaps between skeleton / error / content, so switching tabs never rebuilds the page.
  return (
    <View style={[styles.root, { paddingTop: topPad }]}>
      {toolbarBlock}
      {loading ? (
        <View style={styles.skeletonWrap}>
          <SkeletonGroup
            count={skeletonRows}
            gap={space.md}
            renderRow={renderSkeletonRow ?? (() => <ClipCardSkeleton />)}
          />
        </View>
      ) : isError ? (
        <View style={styles.errorBox}>
          <EmptyState
            icon="cloud-offline-outline"
            title="Couldn't load locker"
            description={getApiErrorMessage(error, "Check your connection and try again.")}
            actionLabel="Retry"
            onAction={onRetry}
          />
        </View>
      ) : (
        <>
          <MorphRefreshHeader {...morph.headerProps} />
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, contentStyle, { paddingBottom: bottomPad }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            onScroll={morph.onMorphScroll}
            scrollEventThrottle={morph.scrollEventThrottle}
            refreshControl={
              <RefreshControl
                refreshing={morph.refreshing}
                onRefresh={morph.onRefreshControl}
                tintColor={c.brandAccent}
              />
            }
          >
            {children}
            {listFooter}
          </ScrollView>
        </>
      )}
    </View>
  );
}
