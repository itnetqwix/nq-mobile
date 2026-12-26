import React from "react";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { unwrapApiData } from "../../lib/http/unwrapApiData";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { fetchWaitlistJoined, setWaitlistJoined } from "./waitlistApi";
import { space } from "../../theme";

const key = (trainerId: string) => ["waitlist", trainerId] as const;

/** "Notify me when a slot opens" — backend pings on cancellations and reschedules. */
export function WaitlistToggle({ trainerId }: { trainerId: string }) {
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: key(trainerId),
    queryFn: () => fetchWaitlistJoined(trainerId),
  });

  const toggle = useMutation({
    mutationFn: (join: boolean) => setWaitlistJoined(trainerId, join),
    onSuccess: (joined) => queryClient.setQueryData(key(trainerId), joined),
    onError: (err) => Alert.alert(t("waitlist.join"), getApiErrorMessage(err, "Could not update waitlist.")),
  });

  if (status.data === undefined) return null;
  const joined = status.data;

  return (
    <Button
      variant="secondary"
      leftIcon={joined ? "notifications-off-outline" : "notifications-outline"}
      label={joined ? t("waitlist.leave") : t("waitlist.join")}
      loading={toggle.isPending}
      onPress={() => toggle.mutate(!joined)}
      style={{ marginTop: 12, marginHorizontal: space.md }}
    />
  );
}
