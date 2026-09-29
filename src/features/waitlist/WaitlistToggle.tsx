import React from "react";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { unwrapApiData } from "../../lib/http/unwrapApiData";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";

const key = (trainerId: string) => ["waitlist", trainerId] as const;

/** "Notify me when a slot opens" — backend pings on cancellations and reschedules. */
export function WaitlistToggle({ trainerId }: { trainerId: string }) {
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const url = API_ROUTES.waitlist.trainer(trainerId);

  const status = useQuery({
    queryKey: key(trainerId),
    queryFn: async () => unwrapApiData<{ joined: boolean }>(await apiClient.get(url))?.joined ?? false,
  });

  const toggle = useMutation({
    mutationFn: async (join: boolean) => {
      const res = join ? await apiClient.post(url) : await apiClient.delete(url);
      return unwrapApiData<{ joined: boolean }>(res)?.joined ?? join;
    },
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
      style={{ marginTop: 12 }}
    />
  );
}
