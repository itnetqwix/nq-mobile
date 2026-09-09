/**
 * Practice Session — trainers only: pure live-lesson practice studio.
 */

import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AccountType } from "../../../constants/accountType";
import type { HomeStackParamList } from "../../../navigation/types";
import { useAuth } from "../../auth/context/AuthContext";
import { PracticeStudio } from "../../practice-session/PracticeStudio";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { canAccessPracticeTools } from "../../../lib/locker/toolsPack";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { space, typography, useThemeColors } from "../../../theme";

export function PracticeSessionScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const { accountType } = useAuth();
  const c = useThemeColors();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    if (accountType !== AccountType.TRAINER) {
      navigation.goBack();
      return;
    }
    void fetchStorageInfo()
      .then((info) => {
        setAllowed(
          info.practiceToolsAllowed === true ||
            (info.practiceToolsAllowed !== false &&
              canAccessPracticeTools(
                (info.entitlements as { toolsPack?: string } | undefined)?.toolsPack
              ))
        );
      })
      .catch(() => setAllowed(false));
  }, [accountType, navigation]);

  if (accountType !== AccountType.TRAINER) {
    return null;
  }

  if (allowed === null) {
    return null;
  }

  if (!allowed) {
    return (
      <View
        style={{
          flex: 1,
          padding: space.lg,
          justifyContent: "center",
          backgroundColor: c.bg,
        }}
      >
        <Text style={{ ...typography.subtitle, color: c.text, fontWeight: "700" }}>
          Practice tools need Plus
        </Text>
        <Text style={{ ...typography.body, color: c.textMuted, marginTop: space.sm }}>
          Solo Practice Session unlocks on Plus locker and above.
        </Text>
        <Pressable
          onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
          style={{
            marginTop: space.lg,
            alignSelf: "flex-start",
            paddingVertical: space.sm,
            paddingHorizontal: space.md,
            borderRadius: 10,
            backgroundColor: c.brand,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "700" }}>View locker plans</Text>
        </Pressable>
      </View>
    );
  }

  return <PracticeStudio onExit={() => navigation.goBack()} />;
}
