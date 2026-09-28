import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  fetchFriends,
  fetchSentFriendRequests,
  postCancelFriendRequest,
  postSendFriendRequest,
} from "../../home/api/homeApi";
import { useThemeColors, radii, space, typography, type AppColors } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Icon } from "@/components/ui";

type FriendStatus = "none" | "friends" | "request_sent";

function idFromRef(ref: unknown): string | null {
  if (!ref) return null;
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && ref !== null && "_id" in ref) {
    const id = (ref as { _id?: unknown })._id;
    return id != null ? String(id) : null;
  }
  return null;
}

type Props = {
  peerId: string;
  currentUserId: string;
  enabled: boolean;
};

/** Add / cancel friend on expert peer profiles (trainer→trainer). */
export function PeerConnectActions({ peerId, currentUserId, enabled }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = React.useMemo(() => makeStyles(c), [c]);
  const [status, setStatus] = useState<FriendStatus>("none");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled || !peerId || peerId === currentUserId) {
      setReady(false);
      return;
    }
    try {
      const [friends, sent] = await Promise.all([
        fetchFriends(),
        fetchSentFriendRequests(),
      ]);
      const friendIds = new Set<string>();
      for (const f of friends ?? []) {
        const rid = idFromRef(f?.receiverId) ?? idFromRef(f?._id);
        const sid = idFromRef(f?.senderId);
        if (rid) friendIds.add(rid);
        if (sid) friendIds.add(sid);
      }
      friendIds.delete(currentUserId);
      if (friendIds.has(peerId)) setStatus("friends");
      else if ((sent ?? []).some((r) => idFromRef(r?.receiverId) === peerId)) {
        setStatus("request_sent");
      } else setStatus("none");
      setReady(true);
    } catch {
      setStatus("none");
      setReady(true);
    }
  }, [enabled, peerId, currentUserId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!enabled) return null;

  if (!ready) {
    return (
      <View style={styles.wrap}>
        <ActivityIndicator size="small" color={c.brandNavy} />
      </View>
    );
  }

  if (status === "friends") {
    return (
      <View style={styles.wrap}>
        <View style={styles.friendsChip}>
          <Icon name="checkmark-circle" size={15} color={c.success} />
          <Text style={styles.friendsText}>
            {t("community.friends", { defaultValue: "Friends" })}
          </Text>
        </View>
      </View>
    );
  }

  const onPress = async () => {
    setBusy(true);
    try {
      if (status === "none") {
        await postSendFriendRequest(peerId);
        setStatus("request_sent");
      } else {
        await postCancelFriendRequest(peerId);
        setStatus("none");
      }
    } catch (e: any) {
      Alert.alert(
        t("common.error", { defaultValue: "Error" }),
        e?.message || t("community.actionFailed", { defaultValue: "Something went wrong." })
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        style={({ pressed }) => [
          status === "none" ? styles.connectBtn : styles.pendingBtn,
          pressed && { opacity: 0.9 },
          busy && { opacity: 0.6 },
        ]}
        onPress={onPress}
        disabled={busy}
        hitSlop={6}
        accessibilityRole="button"
      >
        {busy ? (
          <ActivityIndicator size="small" color={status === "none" ? c.brandTextOn : c.warning} />
        ) : (
          <>
            <Icon
              name={status === "none" ? "person-add-outline" : "time-outline"}
              size={16}
              color={status === "none" ? c.brandTextOn : c.warning}
            />
            <Text style={status === "none" ? styles.connectText : styles.pendingText}>
              {status === "none"
                ? t("community.connect", { defaultValue: "Add friend" })
                : t("community.pending", { defaultValue: "Cancel request" })}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

function makeStyles(c: AppColors) {
  return StyleSheet.create({
    wrap: {
      minHeight: 36,
      justifyContent: "center",
    },
    connectBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 36,
      borderRadius: radii.pill,
      backgroundColor: c.brandNavy,
      paddingHorizontal: space.md,
    },
    connectText: {
      ...typography.bodySm,
      fontWeight: "700",
      color: c.brandTextOn,
    },
    pendingBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 36,
      borderRadius: radii.pill,
      backgroundColor: c.warning + "22",
      paddingHorizontal: space.md,
    },
    pendingText: {
      ...typography.bodySm,
      fontWeight: "700",
      color: c.warning,
    },
    friendsChip: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      minHeight: 32,
      paddingHorizontal: 12,
      borderRadius: radii.pill,
      backgroundColor: c.success + "18",
    },
    friendsText: {
      ...typography.bodySm,
      fontWeight: "700",
      color: c.success,
    },
  });
}
