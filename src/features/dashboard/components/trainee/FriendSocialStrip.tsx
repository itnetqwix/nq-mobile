import React from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { getS3ImageUrl } from "../../../../lib/imageUtils";
import {
  getTrainerFriendsWhoBooked,
  getTrainerFriendsWhoFavorited,
  type TrainerFriendPeer,
} from "../../../bookexpert/lib/trainerUtils";
import { useThemeColors, useThemedStyles } from "../../../../theme";
import { Icon } from "@/components/ui";

type Props = {
  trainer: Record<string, unknown>;
  style?: StyleProp<ViewStyle>;
};

type StripStyles = ReturnType<typeof useStripStyles>;

function PeerAvatar({
  peer,
  badge,
  styles,
  c,
}: {
  peer: TrainerFriendPeer;
  badge: "heart" | "calendar";
  styles: StripStyles;
  c: ReturnType<typeof useThemeColors>;
}) {
  const [failed, setFailed] = React.useState(false);
  const url = getS3ImageUrl(peer.profile_picture);
  return (
    <View style={styles.avatarWrap}>
      {url && !failed ? (
        <Image
          source={{ uri: url }}
          style={styles.avatar}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <View style={styles.initialCircle}>
            <Icon name="person" size={12} color={c.brandTextOn} />
          </View>
        </View>
      )}
      <View
        style={[
          styles.badge,
          badge === "heart" ? styles.badgeHeart : styles.badgeCalendar,
        ]}
      >
        <Icon
          name={badge === "heart" ? "heart" : "calendar"}
          size={8}
          color={c.brandTextOn}
        />
      </View>
    </View>
  );
}

function AvatarCluster({
  peers,
  badge,
  styles,
  c,
}: {
  peers: TrainerFriendPeer[];
  badge: "heart" | "calendar";
  styles: StripStyles;
  c: ReturnType<typeof useThemeColors>;
}) {
  if (!peers.length) return null;
  return (
    <View style={styles.cluster}>
      {peers.map((peer, index) => (
        <View
          key={`${peer._id}-${index}`}
          style={[styles.clusterItem, index > 0 && styles.clusterOverlap]}
        >
          <PeerAvatar peer={peer} badge={badge} styles={styles} c={c} />
        </View>
      ))}
    </View>
  );
}

/** Overlapping friend avatars — favorites (heart) and sessions (calendar), no labels. */
export function FriendSocialStrip({ trainer, style }: Props) {
  const c = useThemeColors();
  const styles = useStripStyles();
  const favorited = getTrainerFriendsWhoFavorited(trainer);
  const booked = getTrainerFriendsWhoBooked(trainer);
  if (!favorited.length && !booked.length) return null;

  return (
    <View style={[styles.row, style]}>
      <AvatarCluster peers={booked} badge="calendar" styles={styles} c={c} />
      {booked.length > 0 && favorited.length > 0 ? (
        <View style={styles.divider} />
      ) : null}
      <AvatarCluster peers={favorited} badge="heart" styles={styles} c={c} />
    </View>
  );
}

function useStripStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginTop: 6,
      },
      cluster: { flexDirection: "row", alignItems: "center" },
      clusterItem: {},
      clusterOverlap: { marginLeft: -10 },
      divider: {
        width: 1,
        height: 20,
        backgroundColor: palette.chatDayPill,
      },
      avatarWrap: { position: "relative" },
      avatar: {
        width: 28,
        height: 28,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: palette.surfaceElevated,
        backgroundColor: palette.neutral200,
      },
      avatarFallback: {
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandAccent,
      },
      initialCircle: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
      },
      badge: {
        position: "absolute",
        right: -2,
        bottom: -2,
        width: 14,
        height: 14,
        borderRadius: 7,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: palette.surfaceElevated,
      },
      badgeHeart: { backgroundColor: palette.danger },
      badgeCalendar: { backgroundColor: palette.info },
    })
  );
}
