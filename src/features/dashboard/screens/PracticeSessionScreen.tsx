/**
 * Practice Session — trainers only: pure live-lesson practice studio.
 */

import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useEffect } from "react";
import { AccountType } from "../../../constants/accountType";
import type { HomeStackParamList } from "../../../navigation/types";
import { useAuth } from "../../auth/context/AuthContext";
import { PracticeStudio } from "../../practice-session/PracticeStudio";

export function PracticeSessionScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const { accountType } = useAuth();

  useEffect(() => {
    if (accountType !== AccountType.TRAINER) {
      navigation.goBack();
    }
  }, [accountType, navigation]);

  if (accountType !== AccountType.TRAINER) {
    return null;
  }

  return <PracticeStudio onExit={() => navigation.goBack()} />;
}
