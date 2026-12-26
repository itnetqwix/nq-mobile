import { isAxiosError } from "axios";

/** The API's reason when it refused to end the lesson (retrying cannot help), else null. */
export function lessonEndRefusalMessage(err: unknown): string | null {
  if (!isAxiosError(err) || err.response?.status !== 400) return null;
  const reason = (err.response.data as { error?: unknown } | undefined)?.error;
  return typeof reason === "string" && reason ? reason : null;
}
