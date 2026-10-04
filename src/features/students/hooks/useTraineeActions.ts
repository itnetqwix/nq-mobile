import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { openChatWithUser } from "../../chats/lib/openChatWithUser";
import { sendTraineeNudge } from "../../dashboard/api/trainerNotesApi";

type Trainee = Record<string, unknown>;

/** Message + nudge actions shared by the enthusiasts list and the enthusiast profile modal. */
export function useTraineeActions() {
  const { t } = useAppTranslation();
  const navigation = useNavigation();
  const [messageBusyId, setMessageBusyId] = useState<string | null>(null);
  const [nudgeBusyId, setNudgeBusyId] = useState<string | null>(null);

  const handleMessage = useCallback(
    async (trainee: Trainee) => {
      const id = String(trainee._id ?? "");
      if (!id) return;
      setMessageBusyId(id);
      try {
        await openChatWithUser(
          navigation,
          {
            _id: id,
            fullname: String(trainee.fullname ?? trainee.fullName ?? t("trainees.studentDefault")),
            profile_picture: trainee.profile_picture as string | undefined,
          },
          t
        );
      } finally {
        setMessageBusyId(null);
      }
    },
    [navigation, t]
  );

  const handleNudge = useCallback(
    async (trainee: Trainee) => {
      const id = String(trainee._id ?? "");
      const name = String(trainee.fullname ?? trainee.fullName ?? t("trainees.studentDefault"));
      if (!id) return;
      setNudgeBusyId(id);
      try {
        const { sent, message } = await sendTraineeNudge({ traineeId: id, template: "comeback" });
        if (sent) {
          Alert.alert(
            t("trainees.nudgeSentTitle", { defaultValue: "Nudge sent" }),
            message || t("trainees.nudgeSentBody", { name, defaultValue: "{{name}} received a booking reminder." })
          );
        } else {
          Alert.alert(t("common.error"), message || t("trainees.nudgeFailed", { defaultValue: "Could not send nudge." }));
        }
      } catch {
        Alert.alert(t("common.error"), t("trainees.nudgeFailed", { defaultValue: "Could not send nudge." }));
      } finally {
        setNudgeBusyId(null);
      }
    },
    [t]
  );

  return { handleMessage, handleNudge, messageBusyId, nudgeBusyId };
}
