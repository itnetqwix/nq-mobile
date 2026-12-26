import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Banner } from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { cancelPendingDeletion, getLifecycleState } from "../../auth/api/accountDeletionApi";
import { useAuth } from "../../auth/context/AuthContext";

/**
 * Shown after sign-in while the account is scheduled for deletion, so nobody has to find the
 * delete screen to keep it. Inline on purpose: a modal opened while sign-in is still moving
 * screens can freeze iOS. Nothing is shown when the server cannot say.
 */
export function PendingDeletionNotice() {
  const { t } = useAppTranslation();
  const { status } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["account-lifecycle", "state"];
  const lifecycle = useQuery({
    queryKey,
    queryFn: getLifecycleState,
    enabled: status === "signedIn",
    retry: false,
    staleTime: 30_000,
  });
  const keep = useMutation({
    mutationFn: cancelPendingDeletion,
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  if (status !== "signedIn" || !lifecycle.data?.pendingDeletion) return null;
  const deadline = lifecycle.data.restoreDeadline;
  const when = deadline
    ? t("deleteAccount.pendingBody", {
        date: new Date(deadline).toLocaleDateString(undefined, {
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      })
    : t("deleteAccount.pendingBodyNoDate");

  return (
    <Banner
      tone="danger"
      title={t("deleteAccount.pendingTitle")}
      description={keep.error ? getApiErrorMessage(keep.error) : when}
      action={{
        label: t("deleteAccount.cancelDeletion"),
        onPress: () => {
          if (!keep.isPending) keep.mutate();
        },
      }}
    />
  );
}
