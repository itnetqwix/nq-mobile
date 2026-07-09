/**
 * PeerJoinedModal — RN port of the reactstrap "Join the meeting" prompt the web
 * shows in `portrait-calling/index.jsx → showPartnerJoinedPrompt`.
 *
 * Triggered by `CallContext.peerJoined` (set from the engine's
 * `onPeerJoined` callback which fires on the inbound `ON_CALL_JOIN` event from
 * the backend relay). Auto-dismisses after 8 s for a non-blocking flow.
 */

import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { ImageWithSkeleton } from "../../../components/ui";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { useThemedStyles } from "../../../theme";
import { useCall } from "../CallContext";
import { meetingTheme } from "../meetingTheme";

export function PeerJoinedModal() {
  const { peerJoined, peer, acknowledgePeerJoined } = useCall();
  const name = peer?.fullname || peer?.fullName || "Your partner";
  const avatarUrl = peerJoined ? getS3ImageUrl(peer?.profile_picture) : "";
  const [avatarFailed, setAvatarFailed] = useState(false);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      backdrop: {
        flex: 1,
        backgroundColor: meetingTheme.scrim,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      },
      card: {
        width: "100%",
        maxWidth: 340,
        backgroundColor: palette.surfaceElevated,
        borderRadius: 20,
        padding: 22,
        alignItems: "center",
        gap: 12,
      },
      avatar: {
        width: 72,
        height: 72,
        borderRadius: 999,
      },
      avatarFallback: {
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: {
        color: palette.brandTextOn,
        fontSize: 32,
        fontWeight: "700",
      },
      title: {
        fontSize: 18,
        fontWeight: "700",
        color: palette.text,
        textAlign: "center",
      },
      subtitle: {
        fontSize: 14,
        color: palette.textMuted,
        textAlign: "center",
      },
      cta: {
        marginTop: 8,
        backgroundColor: palette.brandNavy,
        paddingHorizontal: 24,
        paddingVertical: 10,
        borderRadius: 999,
      },
      ctaText: {
        color: palette.brandTextOn,
        fontWeight: "700",
      },
    })
  );

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  useEffect(() => {
    if (!peerJoined) return;
    const id = setTimeout(() => acknowledgePeerJoined(), 8_000);
    return () => clearTimeout(id);
  }, [peerJoined, acknowledgePeerJoined]);

  if (!peerJoined) return null;

  return (
    <Modal
      animationType="fade"
      transparent
      visible
      onRequestClose={acknowledgePeerJoined}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {avatarUrl && !avatarFailed ? (
            <ImageWithSkeleton
              uri={avatarUrl}
              width={72}
              height={72}
              borderRadius={36}
              resizeMode="cover"
              style={styles.avatar}
              onLoadError={() => setAvatarFailed(true)}
              accessibilityLabel={`${name} photo`}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitial}>{name[0]?.toUpperCase() ?? "?"}</Text>
            </View>
          )}
          <Text style={styles.title}>{name} joined the meeting</Text>
          <Text style={styles.subtitle}>
            Your session has now begun. Say hello!
          </Text>
          <Pressable style={styles.cta} onPress={acknowledgePeerJoined}>
            <Text style={styles.ctaText}>Got it</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
