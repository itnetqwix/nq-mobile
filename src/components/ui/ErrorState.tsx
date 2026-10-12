import React from "react";
import { EmptyState } from "./EmptyState";

type Props = {
  onRetry: () => void;
  title?: string;
  description?: string;
};

/** A failed load (network / server) with a Retry — never show this as an "empty" list. */
export function ErrorState({
  onRetry,
  title = "Couldn't load this",
  description = "Check your connection and try again.",
}: Props) {
  return (
    <EmptyState
      icon="cloud-offline-outline"
      title={title}
      description={description}
      actionLabel="Try again"
      onAction={onRetry}
    />
  );
}
