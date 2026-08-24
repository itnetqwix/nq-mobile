import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useThemeColors } from "../../../theme";
import { PinVerifyModal } from "../security/PinVerifyModal";
import { isPinSessionValid } from "../security/pinSessionStore";
import { walletAmountVisible } from "../walletBalanceDisplayLogic";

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
      <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, rowStyle]}>
        <Text style={amountStyle}>{visible ? amountText : MASK}</Text>
        <Pressable
          onPress={() => void onEye()}
          accessibilityRole="button"
          accessibilityLabel={visible ? "Hide wallet balance" : "Show wallet balance"}
          hitSlop={8}
        >
          <Ionicons
            name={visible ? "eye-off-outline" : "eye-outline"}
            size={22}
            color={eyeColor}
          />
        </Pressable>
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
