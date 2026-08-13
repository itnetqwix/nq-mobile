/** User-facing copy for instant-lesson accept/decline errors (REST + socket). */
export function instantAcceptErrorMessage(
  code: string | undefined,
  apiMessage?: string | null
): string {
  const msg = String(apiMessage ?? "").trim();
  if (msg) return msg;

  switch (String(code ?? "").toLowerCase()) {
    case "expired":
      return "This request expired before you could confirm. The enthusiast can send a new instant lesson request.";
    case "conflict":
      return "You already have another session at this time. Decline this request or finish the overlapping booking first.";
    case "invalid_booking":
    case "not_updated":
      return "This lesson is no longer waiting for confirmation. Pull to refresh your sessions and try again.";
    case "missing_fields":
      return "This session is missing booking details. Close and reopen it, then try again.";
    case "accept_timeout":
      return "The server did not respond. Check your connection and try again.";
    case "not_connected":
      return "You are offline. Reconnect and try again.";
    case "accept_failed":
    case "server_error":
      return "Could not confirm this lesson. Pull to refresh and try again.";
    default:
      return "Could not confirm this lesson. Please try again.";
  }
}
