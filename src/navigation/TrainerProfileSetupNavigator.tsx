import React, { useState } from "react";
import { Alert } from "react-native";
import { Button } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../features/auth/context/AuthContext";
import { CredentialsManager } from "../features/trainer-profile/components/CredentialsManager";
import { saveTrainerCredentials } from "../features/trainer-profile/lib/trainerProfileSetup";
import { getApiErrorMessage } from "../lib/http/getApiErrorMessage";

type Props = { onComplete: () => void };

/** First-run Expert setup. Entries save as they are added; this only closes the step. */
export function TrainerProfileSetupNavigator({ onComplete }: Props) {
  const { t } = useAppTranslation();
  const { user, refreshUser } = useAuth();
  const [saving, setSaving] = useState(false);

  const leave = async (options: { completed?: boolean; skipped?: boolean }) => {
    setSaving(true);
    try {
      await saveTrainerCredentials(user, {}, options);
      await refreshUser();
      onComplete();
    } catch (e) {
      Alert.alert(t("trainerProfile.saveFailed"), getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <CredentialsManager
      heading
      footer={(hasEntries) =>
        hasEntries ? (
          <Button label={t("common.continue")} size="lg" loading={saving} onPress={() => void leave({ completed: true })} />
        ) : (
          <Button label={t("trainerProfile.skipForNow")} variant="ghost" loading={saving} onPress={() => void leave({ skipped: true })} />
        )
      }
    />
  );
}
