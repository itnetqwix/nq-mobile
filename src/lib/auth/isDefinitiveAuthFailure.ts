import { isAxiosError } from "axios";

/** 401/403 from the API — safe to clear the local session. */
export function isDefinitiveAuthFailure(error: unknown): boolean {
  if (!isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === 401 || status === 403;
}
