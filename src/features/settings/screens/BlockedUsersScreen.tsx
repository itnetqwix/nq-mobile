/**
 * BlockedUsersScreen — review and unblock people you've previously blocked.
 *
 * Today blocking from a chat or friend row is one-way: there's no UI to see
 * who you've blocked, so an accidental tap is permanent unless you contact
 * support. This screen fixes that.
 *
 *   • Loads `/user/blocked-users` (paginated server-side; we render the page).
 *   • Lets the user unblock with a confirmation alert.
 *   • Invalidates chat + friend caches on success so DM rate-limits clear.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback } from "react";
import { FlashList } from "@shopify/flash-list";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Avatar,
  Button,
  Card,
  ChatRowSkeleton,
  EmptyState,
  ScreenContainer,
  SkeletonGroup,
  StaggerIn,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { queryKeys } from "../../../lib/queryKeys";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import {
  fetchBlockedUsers,
  unblockUserById,
  type BlockedUser,
} from "../api/privacyApi";
import { BLOCKED_USERS_KEY } from "../../safety/blockContact";


export function BlockedUsersScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const qc = useQueryClient();

  const styles = useThemedStyles(() =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingVertical: space.smd,
        paddingHorizontal: space.md,
      },
      meta: { flex: 1, gap: space.xxs },
      card: { borderRadius: radii.xl, overflow: "hidden" },
    })
  );

  const q = useQuery({
    queryKey: BLOCKED_USERS_KEY,
    queryFn: fetchBlockedUsers,
    staleTime: 30_000,
  });

  const unblockMut = useMutation({
    mutationFn: (userId: string) => unblockUserById(userId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: BLOCKED_USERS_KEY });
      void qc.invalidateQueries({ queryKey: queryKeys.friends.list });
      void qc.invalidateQueries({ queryKey: queryKeys.chats.conversations });
    },
  });

  const onUnblock = useCallback(
    (u: BlockedUser) => {
      const name = u.fullname ?? u.fullName ?? u.email ?? t("blockList.defaultName", { defaultValue: "this person" });
      Alert.alert(
        t("blockList.unblockConfirmTitle", { defaultValue: "Unblock {{name}}?", name }),
        t("blockList.unblockConfirmBody", {
          defaultValue:
            "They'll be able to message you and see your profile again. You can block them later if needed.",
        }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("blockList.unblockConfirm", { defaultValue: "Unblock" }),
            style: "destructive",
            onPress: () => {
              unblockMut.mutate(u._id, {
                onError: (e) =>
                  Alert.alert(
                    t("blockList.unblockErrorTitle", { defaultValue: "Couldn't unblock" }),
                    getApiErrorMessage(e, t("common.error"))
                  ),
              });
            },
          },
        ]
      );
    },
    [t, unblockMut]
  );

  const renderItem = useCallback(
    ({ item }: { item: BlockedUser }) => {
      const name = item.fullname ?? item.fullName ?? t("blockList.defaultName", { defaultValue: "Account" });
      const blockedAt = item.blocked_at
        ? new Date(item.blocked_at).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : null;
      return (
        <View style={styles.row}>
          <Avatar size="md" name={name} uri={getS3ImageUrl(item.profile_picture) ?? undefined} />
          <View style={styles.meta}>
            <Text style={[typography.subtitle, { color: c.textHeading }]} numberOfLines={1}>
              {name}
            </Text>
            {blockedAt ? (
              <Text style={[typography.caption, { color: c.textMuted }]}>
                {t("blockList.blockedOn", { defaultValue: "Blocked on {{date}}", date: blockedAt })}
              </Text>
            ) : null}
          </View>
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            label={t("blockList.unblock", { defaultValue: "Unblock" })}
            loading={unblockMut.isPending && unblockMut.variables === item._id}
            disabled={unblockMut.isPending}
            onPress={() => onUnblock(item)}
            accessibilityLabel={t("blockList.unblockA11y", {
              defaultValue: "Unblock {{name}}",
              name,
            })}
          />
        </View>
      );
    },
    [styles, c.text, c.textMuted, t, onUnblock, unblockMut]
  );

  return (
    <ScreenContainer padding="md" background={c.surface}>
      {q.isLoading ? (
        <Card variant="outlined" padding={0} style={styles.card}>
          <SkeletonGroup count={4} renderRow={() => <ChatRowSkeleton />} />
        </Card>
      ) : q.isError ? (
        <EmptyState
          icon="alert-circle-outline"
          title={t("blockList.errorTitle", { defaultValue: "Couldn't load your block list" })}
          description={getApiErrorMessage(q.error, t("common.error"))}
          actionLabel={t("common.retry", { defaultValue: "Retry" })}
          onAction={() => q.refetch()}
        />
      ) : (q.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon="happy-outline"
          title={t("blockList.emptyTitle", { defaultValue: "No one is blocked" })}
          description={t("blockList.emptyBody", {
            defaultValue:
              "If you ever need to block someone, open their profile or a chat and pick \"Block\".",
          })}
        />
      ) : (
        <StaggerIn index={1}>
        <Card variant="outlined" padding={0} style={styles.card}>
          <FlashList
            data={q.data ?? []}
            keyExtractor={(u) => u._id}
            renderItem={renderItem}
            {...FLASHLIST_PERF_DEFAULTS}
            ItemSeparatorComponent={() => (
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: 64 + space.xs }} />
            )}
            scrollEnabled={false}
          />
        </Card>
        </StaggerIn>
      )}
    </ScreenContainer>
  );
}
