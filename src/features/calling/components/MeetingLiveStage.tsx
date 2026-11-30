/**
 * Full-stage live WebRTC view when trainer focuses a camera tile (web `selectedUser` parity).
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { MediaStream } from "react-native-webrtc";

import { meetingTheme } from "../meetingTheme";
import type { CallParticipant } from "../types";
import { UserBox } from "./UserBox";

type Props = {
  user: CallParticipant | null;
  stream: MediaStream | null;
  isStreamOff?: boolean;
  muted?: boolean;
  label: string;
  onClearFocus?: () => void;
  isTrainer?: boolean;
  speakingLevel?: number;
};

export function MeetingLiveStage({
  user,
  stream,
  isStreamOff,
  muted,
  label,
  onClearFocus,
  isTrainer,
  speakingLevel = 0,
}: Props) {
  return (
    <View style={styles.root}>
      <UserBox
        user={user}
        stream={stream}
        isStreamOff={isStreamOff}
        muted={muted}
        mirrorPreview={false}
        fallbackLabel={label}
        style={styles.video}
        zOrder={1}
        speakingLevel={speakingLevel}
      />
      {isTrainer && onClearFocus ? (
        <Pressable style={styles.backBtn} onPress={onClearFocus} accessibilityRole="button">
          <Text style={styles.backBtnText}>Back to clips</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    borderRadius: 0,
    overflow: "hidden",
    backgroundColor: meetingTheme.videoPlaceholder,
  },
  video: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  backBtn: {
    position: "absolute",
    top: 12,
    left: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: meetingTheme.scrim,
  },
  backBtnText: {
    color: meetingTheme.white,
    fontWeight: "700",
    fontSize: 13,
  },
});
