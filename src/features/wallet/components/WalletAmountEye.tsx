import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { PressableScale } from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useThemeColors } from "../../../theme";
import { PinVerifyModal } from "../security/PinVerifyModal";
import { isPinSessionValid } from "../security/pinSessionStore";
import { walletAmountVisible } from "../walletBalanceDisplayLogic";
import { Icon } from "@/components/ui";

const MASK = "••••••";

type Props = {
  pinSet: boolean;
  amountText: string;
  amountStyle?: object;
  rowStyle?: object;
  /** Icon color — navy card uses on-brand, earnings card uses text. */
  iconColor?: string;
};

export function WalletAmountEye({
  pinSet,
  amountText,
  amountStyle,
  rowStyle,
  iconColor,
}: Props) {
  const c = useThemeColors();
  const eyeColor = iconColor ?? c.text;
  const reduceMotion = useReduceMotion();
  const [revealed, setRevealed] = useState(true);
  const [sessionValid, setSessionValid] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);

  const refreshSession = useCallback(async () => {
    const ok = await isPinSessionValid();
    setSessionValid(ok);
    return ok;
  }, []);

  useEffect(() => {
    void (async () => {
      const ok = await refreshSession();
      setRevealed(!pinSet || ok);
    })();
  }, [pinSet, refreshSession]);

  const visible = walletAmountVisible({
    pinSet,
    revealed,
    pinSessionValid: sessionValid,
  });

  const onEye = async () => {
    if (visible) {
      setRevealed(false);
      return;
    }
    if (!pinSet || (await refreshSession())) {
      setRevealed(true);
      return;
    }
    setPromptOpen(true);
  };

  return (
    <>
      <View style={[styles.row, rowStyle]}>
        {/* Long balances shrink to fit the card instead of overflowing it. */}
        <Animated.View
          key={visible ? "shown" : "hidden"}
          entering={reduceMotion ? undefined : FadeIn.duration(160)}
          exiting={reduceMotion ? undefined : FadeOut.duration(100)}
          style={styles.amountWrap}
        >
          <Text
            style={amountStyle}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
          >
            {visible ? amountText : MASK}
          </Text>
        </Animated.View>
        <PressableScale
          onPress={() => void onEye()}
          accessibilityRole="button"
          accessibilityLabel={visible ? "Hide wallet balance" : "Show wallet balance"}
          hitSlop={8}
          pressedScale={0.88}
          haptic="select"
          style={styles.eye}
        >
          <Icon
            name={visible ? "eye-off-outline" : "eye-outline"}
            size={22}
            color={eyeColor}
          />
        </PressableScale>
      </View>
      <PinVerifyModal
        visible={promptOpen}
        title="Enter wallet PIN"
        onClose={() => setPromptOpen(false)}
        onVerified={() => {
          setSessionValid(true);
          setRevealed(true);
          setPromptOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  amountWrap: { flexShrink: 1 },
  eye: { padding: 4 },
});
