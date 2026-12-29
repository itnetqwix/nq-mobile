import { useQuery } from "@tanstack/react-query";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { canReceiveClipUploads } from "../../../constants/accountType";
import { Button, FriendRowSkeleton, ImageWithSkeleton, SkeletonGroup } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { planSafeServerText } from "../../../lib/locker/planRefusal";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchFriends } from "../../home/api/homeApi";
import { postClipShareRequests } from "../api/clipsShareApi";
import { shareClipExternally } from "../lib/shareClipExternally";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  pageSheetPaddingTop,
  useOverlaySheetStyles,
} from "../../../lib/ui/useOverlaySheetStyles";
import { Icon } from "@/components/ui";

type FriendRow = {
  id: string;
  name: string;
  avatar?: string;
};

type Props = {
  visible: boolean;
  clipIds: string[];
  onClose: () => void;
  onSent: () => void;
};

type ShareTab = "friends" | "link";

export function ClipShareFriendsModal({ visible, clipIds, onClose, onSent }: Props) {
  const { t } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();

  const [tab, setTab] = useState<ShareTab>("friends");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const { data: friendsRaw = [], isLoading } = useQuery({
    queryKey: queryKeys.friends.forClipShare,
    queryFn: fetchFriends,
    enabled: visible,
    staleTime: 60_000,
  });

  const friends: FriendRow[] = useMemo(() => {
    return (friendsRaw as any[])
      .map((f) => {
        const id = String(f._id ?? f.id ?? f.user_id ?? "");
        if (!id) return null;
        if (!canReceiveClipUploads(f.account_type ?? f.accountType)) return null;
        return {
          id,
          name: f.fullname ?? f.full_name ?? f.name ?? f.email ?? t("locker.friendDefault"),
          avatar: f.profile_picture ?? f.avatar,
        };
      })
      .filter(Boolean) as FriendRow[];
  }, [friendsRaw, t]);

  const selectedIds = useMemo(
    () => Object.keys(selected).filter((id) => selected[id]),
    [selected]
  );

  const toggle = useCallback((id: string) => {
    setSelected((s) => ({ ...s, [id]: !s[id] }));
  }, []);

  const sendToFriends = async () => {
    if (clipIds.length === 0) {
      Alert.alert(t("locker.shareSelectClipsTitle"), t("locker.shareSelectClipsBody"));
      return;
    }
    if (selectedIds.length === 0) {
      Alert.alert(t("locker.shareSelectFriendsTitle"), t("locker.shareSelectFriendsBody"));
      return;
    }
    setBusy(true);
    try {
      const result = await postClipShareRequests({ clipIds, friendIds: selectedIds });
      const skipped = result.skipped ?? [];
      const delivered = result.deliveredByFriend ?? {};
      if (skipped.length && !Object.keys(delivered).length) {
        const reason = skipped[0]?.reason;
        Alert.alert(t("locker.shareFailedTitle"), reason ? planSafeServerText(reason) : t("locker.shareFailedBody"));
        return;
      }
      setSelected({});
      onSent();
      onClose();
      Alert.alert(
        t("locker.shareSentTitle"),
        result.message ?? t("locker.shareSentBody", { count: clipIds.length })
      );
    } catch (e) {
      Alert.alert(t("locker.shareFailedTitle"), getApiErrorMessage(e, t("locker.shareFailedBody")));
    } finally {
      setBusy(false);
    }
  };

  const handleExternalShare = async () => {
    if (clipIds.length === 0) return;
    const firstClipId = clipIds[0];
    await shareClipExternally({
      title: t("locker.sharedClipTitle"),
      clipId: firstClipId,
      t,
    });
  };

  const shareButtonLabel = busy
    ? t("locker.sharing")
    : selectedIds.length > 0
      ? t("locker.shareToFriendsSend", { count: selectedIds.length })
      : t("locker.shareToFriendsSelect");

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[overlay.root, { paddingTop: pageSheetPaddingTop(insets, space.sm) }]}>
        <View style={overlay.header}>
          <View style={overlay.headerSide} />
          <Text style={overlay.headerTitle}>{t("locker.shareClipTitle")}</Text>
          <Pressable onPress={onClose} hitSlop={12} disabled={busy} style={overlay.headerSide}>
            <Icon name="close" size={26} color={c.text} style={{ alignSelf: "flex-end" }} />
          </Pressable>
        </View>

        <Text style={styles.lead}>{t("locker.shareToFriendsLead", { count: clipIds.length })}</Text>

        <View style={overlay.tabsRow}>
          <Pressable
            style={[overlay.tabBtn, styles.tabBtn, tab === "friends" && overlay.tabBtnActive]}
            onPress={() => setTab("friends")}
          >
            <Icon
              name="people-outline"
              size={16}
              color={tab === "friends" ? c.brandTextOn : c.textMuted}
            />
            <Text style={[overlay.tabLabel, tab === "friends" && overlay.tabLabelActive]}>
              {t("locker.shareTabFriends")}
            </Text>
          </Pressable>
          <Pressable
            style={[overlay.tabBtn, styles.tabBtn, tab === "link" && overlay.tabBtnActive]}
            onPress={() => setTab("link")}
          >
            <Icon
              name="share-social-outline"
              size={16}
              color={tab === "link" ? c.brandTextOn : c.textMuted}
            />
            <Text style={[overlay.tabLabel, tab === "link" && overlay.tabLabelActive]}>
              {t("locker.shareTabLink")}
            </Text>
          </Pressable>
        </View>

        {tab === "friends" && (
          <>
            {isLoading ? (
              <SkeletonGroup
                count={5}
                gap={0}
                renderRow={() => <FriendRowSkeleton />}
                style={{ marginTop: space.sm }}
              />
            ) : friends.length === 0 ? (
              <View style={overlay.center}>
                <Icon name="people-outline" size={40} color={c.textMuted} />
                <Text style={overlay.muted}>{t("locker.noFriendsForShare")}</Text>
              </View>
            ) : (
              <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
                {friends.map((f) => {
                  const on = !!selected[f.id];
                  return (
                    <Pressable
                      key={f.id}
                      style={[styles.friendRow, on && styles.friendRowOn]}
                      onPress={() => toggle(f.id)}
                      disabled={busy}
                    >
                      {f.avatar ? (
                        <ImageWithSkeleton
                          uri={getS3ImageUrl(f.avatar)}
                          width={40}
                          height={40}
                          borderRadius={20}
                        />
                      ) : (
                        <View style={styles.avatarPh}>
                          <Icon name="person" size={20} color={c.textMuted} />
                        </View>
                      )}
                      <Text style={styles.friendName} numberOfLines={1}>{f.name}</Text>
                      <Icon
                        name={on ? "checkmark-circle" : "ellipse-outline"}
                        size={22}
                        color={on ? c.brandNavy : c.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
              <Button
                label={shareButtonLabel}
                size="lg"
                loading={busy}
                disabled={busy || selectedIds.length === 0}
                onPress={sendToFriends}
              />
            </View>
          </>
        )}

        {tab === "link" && (
          <ScrollView contentContainerStyle={[styles.linkTabContent, { paddingBottom: insets.bottom + 40 }]}>
            <View style={styles.infoBanner}>
              <Icon name="information-circle-outline" size={18} color={c.brandNavy} />
              <Text style={styles.infoText}>{t("locker.externalShareNote")}</Text>
            </View>

            <Pressable
              style={({ pressed }) => [styles.shareOptionRow, pressed && { opacity: 0.85 }]}
              onPress={handleExternalShare}
            >
              <View style={[styles.shareOptionIcon, styles.shareOptionIconInfo]}>
                <Icon name="share-outline" size={22} color={c.info} />
              </View>
              <View style={styles.shareOptionMeta}>
                <Text style={styles.shareOptionTitle}>{t("locker.shareViaOtherApps")}</Text>
                <Text style={styles.shareOptionSub}>{t("locker.shareViaOtherAppsSub")}</Text>
              </View>
              <Icon name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerLabel}>{t("common.or")}</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              style={({ pressed }) => [styles.shareOptionRow, pressed && { opacity: 0.85 }]}
              onPress={() => setTab("friends")}
            >
              <View style={[styles.shareOptionIcon, styles.shareOptionIconSuccess]}>
                <Icon name="people-outline" size={22} color={c.success} />
              </View>
              <View style={styles.shareOptionMeta}>
                <Text style={styles.shareOptionTitle}>{t("locker.sendToNetqwixFriends")}</Text>
                <Text style={styles.shareOptionSub}>{t("locker.sendToNetqwixFriendsSub")}</Text>
              </View>
              <Icon name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      lead: {
        ...typography.bodySm,
        color: palette.textMuted,
        paddingHorizontal: space.md,
        marginBottom: space.sm,
      },
      tabBtn: { flexDirection: "row", justifyContent: "center", gap: 6 },
      emptyWrap: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        padding: space.xl,
        opacity: 0.7,
      },
      friendRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      friendRowOn: { backgroundColor: palette.brandSubtle },
      avatarPh: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: palette.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      friendName: { flex: 1, ...typography.bodyMd, color: palette.text },
      footer: {
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      linkTabContent: {
        padding: space.md,
        gap: space.md,
      },
      infoBanner: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccentSubtle,
      },
      infoText: {
        ...typography.bodySm,
        color: palette.brandNavy,
        flex: 1,
        lineHeight: 18,
      },
      shareOptionRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.md,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      shareOptionIcon: {
        width: 48,
        height: 48,
        borderRadius: radii.md,
        alignItems: "center",
        justifyContent: "center",
      },
      shareOptionIconInfo: { backgroundColor: palette.infoSubtle },
      shareOptionIconSuccess: { backgroundColor: palette.successSubtle },
      shareOptionMeta: { flex: 1 },
      shareOptionTitle: { ...typography.bodyMdStrong, color: palette.text },
      shareOptionSub: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      dividerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginVertical: space.xs,
      },
      dividerLine: {
        flex: 1,
        height: StyleSheet.hairlineWidth,
        backgroundColor: palette.border,
      },
      dividerLabel: { ...typography.caption, color: palette.textMuted },
    })
  );
}
