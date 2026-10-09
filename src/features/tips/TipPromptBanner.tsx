import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "../../components/ui";
import { invalidateSessionsNow } from "../../lib/queryInvalidation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { TipSheet } from "./TipSheet";

const dismissPrefix = "@netqwix:tip.prompt.dismissed:";

/** Also called when the trainee closes the tip sheet offered right after rating. */
export async function dismissTipPrompt(sessionId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(`${dismissPrefix}${sessionId}`, "1");
  } catch {
    /* noop */
  }
}

async function isTipPromptDismissed(sessionId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(`${dismissPrefix}${sessionId}`)) === "1";
  } catch {
    return false;
  }
}

type Props = { sessionId: string; trainerName?: string };

/** Dashboard nudge for a rated lesson the trainee has not tipped yet (e.g. left mid-lesson). */
export function TipPromptBanner({ sessionId, trainerName }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isTipPromptDismissed(sessionId).then((d) => {
      if (!cancelled) setHidden(d);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const dismiss = () => {
    void dismissTipPrompt(sessionId);
    setHidden(true);
  };

  if (hidden && !open) return null;
  const name = trainerName?.trim() || "your Expert";

  return (
    <>
      {hidden ? null : (
        <View style={styles.banner}>
          <Icon name="heart-outline" size={22} color={c.brandNavy} />
          <View style={styles.textCol}>
            <Text style={styles.title}>Send a tip</Text>
            <Text style={styles.sub}>Say thanks to {name} for your lesson.</Text>
          </View>
          <Pressable
            style={styles.cta}
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Send a tip to ${name}`}
          >
            <Text style={styles.ctaText}>Tip</Text>
          </Pressable>
          <Pressable onPress={dismiss} hitSlop={12} accessibilityLabel="Dismiss">
            <Icon name="close" size={20} color={c.textMuted} />
          </Pressable>
        </View>
      )}
      <TipSheet
        visible={open}
        sessionId={sessionId}
        trainerName={trainerName}
        onClose={() => setOpen(false)}
        onTipped={() => {
          dismiss();
          invalidateSessionsNow(queryClient);
        }}
      />
    </>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      banner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.md,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.borderFocus,
      },
      textCol: { flex: 1 },
      title: { ...typography.bodyMd, fontWeight: "700", color: palette.text },
      sub: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      cta: {
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: radii.sm,
        backgroundColor: palette.brandNavy,
      },
      ctaText: { ...typography.caption, fontWeight: "700", color: palette.brandTextOn },
    })
  );
}
