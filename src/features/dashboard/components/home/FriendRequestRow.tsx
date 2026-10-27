import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ImageWithSkeleton } from "../../../../components/ui";
import { getS3ImageUrl } from "../../../../lib/imageUtils";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";

function HomeAvatar({
  uri,
  name,
  size = 56,
  onlineStatus,
}: {
  uri?: string;
  name?: string;
  size?: number;
  onlineStatus?: "online" | "offline";
}) {
  const { t } = useAppTranslation();
  const styles = useAvatarStyles();
  const [failed, setFailed] = React.useState(false);
  const url = getS3ImageUrl(uri);

  React.useEffect(() => {
    setFailed(false);
  }, [uri]);

  const inner =
    !url || failed ? (
      <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.avatarInitial, { fontSize: size * 0.38 }]}>
          {(name ?? "?")[0]?.toUpperCase()}
        </Text>
      </View>
    ) : (
      <ImageWithSkeleton
        uri={url}
        width={size}
        height={size}
        borderRadius={size / 2}
        resizeMode="cover"
        onLoadError={() => setFailed(true)}
        accessibilityLabel={
          name ? t("dashboardHome.photoOf", { name }) : t("dashboardHome.profilePhoto")
        }
      />
    );

  if (!onlineStatus) return inner;

  return (
    <View style={{ width: size, height: size }}>
      {inner}
      <View
        style={
          onlineStatus === "online" ? styles.avatarOnlineDot : styles.avatarOfflineDot
        }
      />
    </View>
  );
}


function useAvatarStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      avatarOnlineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: palette.success,
        borderWidth: 2,
        borderColor: palette.surfaceElevated,
      },
      avatarOfflineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: palette.danger,
        borderWidth: 2,
        borderColor: palette.surfaceElevated,
      },
      avatarFallback: {
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { ...typography.bodyMdStrong, color: palette.brandTextOn },
    })
  );
}

/** Native compact friend-request row (replaces the old web-ported tile layout) */
export function FriendRequestRow({
  request,
  onAccept,
  onReject,
  isLast,
}: {
  request: any;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  isLast?: boolean;
}) {
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        gap: space.sm,
        borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      nameWrap: { flex: 1, minWidth: 0 },
      name: { ...typography.subtitle, color: palette.textHeading },
      sport: { ...typography.caption, color: palette.textMuted, marginTop: 1 },
      actions: { flexDirection: "row", gap: space.xs },
      btn: {
        borderRadius: radii.sm,
        paddingHorizontal: space.sm,
        paddingVertical: 5,
        minWidth: 56,
        alignItems: "center",
      },
      btnText: { ...typography.captionStrong, color: palette.brandTextOn },
    })
  );
  const sender = request?.senderId;
  const name = sender?.fullname || sender?.fullName || t("dashboardHome.userDefault");
  const sport = sender?.sport || sender?.sports?.[0];
  return (
    <View style={styles.row}>
      <HomeAvatar uri={sender?.profile_picture} name={name} size={44} />
      <View style={styles.nameWrap}>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        {!!sport && <Text style={styles.sport} numberOfLines={1}>{sport}</Text>}
      </View>
      <View style={styles.actions}>
        <Pressable
          style={[styles.btn, { backgroundColor: themeColors.success }]}
          onPress={() => onAccept(request._id)}
          accessibilityRole="button"
          accessibilityLabel={t("dashboardHome.acceptRequestA11y", { name })}
        >
          <Text style={styles.btnText}>{t("dashboardHome.accept")}</Text>
        </Pressable>
        <Pressable
          style={[styles.btn, { backgroundColor: themeColors.danger }]}
          onPress={() => onReject(request._id)}
          accessibilityRole="button"
          accessibilityLabel={t("dashboardHome.rejectRequestA11y", { name })}
        >
          <Text style={styles.btnText}>{t("dashboardHome.reject")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
